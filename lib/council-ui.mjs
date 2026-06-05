export const dispatchableRoles = [
  'contrarian',
  'first-principles',
  'expansionist',
  'outsider',
];

export function normalizeDispatchRoles(values) {
  const allowed = new Set(dispatchableRoles);
  const normalized = [];

  for (const value of Array.isArray(values) ? values : []) {
    if (allowed.has(value) && !normalized.includes(value)) {
      normalized.push(value);
    }
  }

  return normalized.length > 0 ? normalized : ['contrarian'];
}

export function nextRoleSelection(currentValues, role) {
  const current = normalizeDispatchRoles(currentValues);

  if (!dispatchableRoles.includes(role)) {
    return current;
  }

  if (current.includes(role)) {
    return current.length === 1
      ? current
      : current.filter((value) => value !== role);
  }

  return [...current, role];
}

export function roleReadsSharedFacts(role, outsiderWithShared) {
  return role === 'outsider' && outsiderWithShared === true;
}

export function sanitizeMarkdownHref(value) {
  const href = String(value || '').trim();

  if (!href) {
    return null;
  }

  try {
    const url = new URL(href);
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? href : null;
  } catch {
    return null;
  }
}

export function latestUserMessageContent(messages) {
  if (!Array.isArray(messages)) {
    return '';
  }

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];

    if (message?.speaker !== 'user') {
      continue;
    }

    const content = typeof message.content === 'string' ? message.content.trim() : '';

    if (content) {
      return content;
    }
  }

  return '';
}
