import { prisma } from './prisma.mjs';

export const USER_TOKEN_QUOTA = 500000;
export const ADMIN_TOKEN_QUOTA = 10000000;
export const INPUT_TOKEN_LIMIT = 4000;
export const REQUEST_COOLDOWN_MS = 3000;
export const ROLE_RESPONSE_TOKEN_BUDGET = 1200;

function createStatusError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function normalizeUserId(userId) {
  if (typeof userId !== 'string' || !userId.trim()) {
    throw createStatusError('请先登录。', 401);
  }

  return userId.trim();
}

function scopedCooldownKey(userId, scope = '') {
  const resolvedUserId = normalizeUserId(userId);
  const resolvedScope = typeof scope === 'string' ? scope.trim() : '';

  return resolvedScope ? `${resolvedUserId}:${resolvedScope}` : resolvedUserId;
}

function normalizeTokenCount(value) {
  return Number.isInteger(value) && value > 0 ? value : 0;
}

async function runTransaction(db, callback) {
  if (typeof db.$transaction === 'function') {
    return db.$transaction(callback);
  }

  return callback(db);
}

function isCjkCharacter(character) {
  return /[\u3400-\u9fff\uf900-\ufaff]/u.test(character);
}

export function estimateInputTokens(text) {
  const content = typeof text === 'string' ? text : '';

  if (!content) {
    return 0;
  }

  let cjkTokens = 0;
  let otherCharacters = 0;

  for (const character of content) {
    if (isCjkCharacter(character)) {
      cjkTokens += 1;
    } else if (!/\s/u.test(character)) {
      otherCharacters += 1;
    }
  }

  return cjkTokens + Math.ceil(otherCharacters / 4);
}

function textFromContent(content) {
  if (typeof content === 'string') {
    return content;
  }

  if (Array.isArray(content)) {
    return content.map(textFromContent).filter(Boolean).join('');
  }

  if (!content || typeof content !== 'object') {
    return '';
  }

  if (typeof content.text === 'string') {
    return content.text;
  }

  if (typeof content.output_text === 'string') {
    return content.output_text;
  }

  if (typeof content.message === 'string') {
    return content.message;
  }

  if (content.content) {
    return textFromContent(content.content);
  }

  return '';
}

export function estimateMessagesTokens(messages) {
  if (!Array.isArray(messages)) {
    return 0;
  }

  return messages.reduce(
    (total, message) => total + estimateInputTokens(textFromContent(message?.content)),
    0,
  );
}

export function estimateChatRequestBudget(messages, {
  responseTokenBudget = ROLE_RESPONSE_TOKEN_BUDGET,
} = {}) {
  return estimateMessagesTokens(messages) + normalizeTokenCount(responseTokenBudget);
}

export function assertInputWithinLimit(
  text,
  {
    maxTokens = INPUT_TOKEN_LIMIT,
  } = {},
) {
  if (estimateInputTokens(text) > maxTokens) {
    throw createStatusError('单条消息过长', 413);
  }
}

export function createRequestCooldown({
  cooldownMs = REQUEST_COOLDOWN_MS,
  now = () => Date.now(),
} = {}) {
  if (!Number.isInteger(cooldownMs) || cooldownMs <= 0) {
    throw new Error('cooldownMs must be a positive integer.');
  }

  const lastRequestAtByUser = new Map();

  return {
    check(userId) {
      const key = normalizeUserId(userId);
      const currentTime = now();
      const lastRequestAt = lastRequestAtByUser.get(key);

      if (Number.isInteger(lastRequestAt)) {
        const elapsedMs = currentTime - lastRequestAt;

        if (elapsedMs < cooldownMs) {
          return {
            allowed: false,
            retryAfterMs: cooldownMs - elapsedMs,
          };
        }
      }

      lastRequestAtByUser.set(key, currentTime);

      return {
        allowed: true,
        retryAfterMs: 0,
      };
    },
    reset(userId) {
      lastRequestAtByUser.delete(normalizeUserId(userId));
    },
    clear() {
      lastRequestAtByUser.clear();
    },
  };
}

export const userRequestCooldown = createRequestCooldown();

export function createTokenBudgetReservations() {
  const reservedTokensByUser = new Map();

  return {
    reserve(userId, tokens) {
      const key = normalizeUserId(userId);
      const safeTokens = normalizeTokenCount(tokens);

      if (safeTokens === 0) {
        return {
          tokens: 0,
          release() {},
        };
      }

      reservedTokensByUser.set(key, (reservedTokensByUser.get(key) || 0) + safeTokens);

      let released = false;

      return {
        tokens: safeTokens,
        release() {
          if (released) {
            return;
          }

          released = true;
          const current = reservedTokensByUser.get(key) || 0;
          const next = Math.max(0, current - safeTokens);

          if (next === 0) {
            reservedTokensByUser.delete(key);
          } else {
            reservedTokensByUser.set(key, next);
          }
        },
      };
    },
    reservedForUser(userId) {
      return reservedTokensByUser.get(normalizeUserId(userId)) || 0;
    },
    clear() {
      reservedTokensByUser.clear();
    },
  };
}

export const tokenBudgetReservations = createTokenBudgetReservations();

export function checkUserRequestCooldown(userId, {
  cooldown = userRequestCooldown,
  scope = '',
} = {}) {
  const result = cooldown.check(scopedCooldownKey(userId, scope));

  if (!result.allowed) {
    throw createStatusError('请稍候再试', 429);
  }

  return result;
}

export async function checkAndReserve({
  userId,
  reserveTokens = 0,
  reservations = tokenBudgetReservations,
  db = prisma,
} = {}) {
  const resolvedUserId = normalizeUserId(userId);
  const safeReserveTokens = normalizeTokenCount(reserveTokens);
  const user = await db.user.findUnique({
    where: {
      id: resolvedUserId,
    },
    select: {
      id: true,
      tokenUsed: true,
      tokenQuota: true,
      banned: true,
    },
  });

  if (!user) {
    throw createStatusError('请先登录。', 401);
  }

  if (user.banned) {
    throw createStatusError('账号已封禁，请联系管理员', 403);
  }

  if (user.tokenUsed >= user.tokenQuota) {
    throw createStatusError('额度不足，请联系管理员', 402);
  }

  const inFlightTokens = reservations?.reservedForUser?.(resolvedUserId) || 0;

  if (user.tokenUsed + inFlightTokens + safeReserveTokens > user.tokenQuota) {
    throw createStatusError('额度不足，请联系管理员', 402);
  }

  const reservation = reservations?.reserve?.(resolvedUserId, safeReserveTokens);

  return {
    ...user,
    inFlightTokens,
    reservedTokens: safeReserveTokens,
    releaseReservedTokens: () => reservation?.release?.(),
  };
}

export async function commitUsage({
  userId,
  topicId = null,
  model = '',
  tokensIn = 0,
  tokensOut = 0,
  db = prisma,
} = {}) {
  const resolvedUserId = normalizeUserId(userId);
  const safeTokensIn = normalizeTokenCount(tokensIn);
  const safeTokensOut = normalizeTokenCount(tokensOut);
  const totalTokens = safeTokensIn + safeTokensOut;
  const selectedModel = typeof model === 'string' && model.trim() ? model.trim() : 'unknown';

  return runTransaction(db, async (tx) => {
    const user = await tx.user.update({
      where: {
        id: resolvedUserId,
      },
      data: {
        tokenUsed: {
          increment: totalTokens,
        },
      },
      select: {
        tokenUsed: true,
        tokenQuota: true,
      },
    });

    await tx.usageLog.create({
      data: {
        userId: resolvedUserId,
        topicId: topicId || null,
        model: selectedModel,
        tokensIn: safeTokensIn,
        tokensOut: safeTokensOut,
      },
    });

    return user;
  });
}
