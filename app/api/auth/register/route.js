import bcrypt from 'bcryptjs';

import { prisma } from '../../../../lib/prisma.mjs';
import {
  checkRateLimit,
  registerRateLimiter,
} from '../../../../lib/rate-limit.mjs';
import {
  authCredentialsSchema,
  validationErrorMessage,
} from '../../../../lib/validation.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  const rateLimit = checkRateLimit(registerRateLimiter, request, 'auth:register');

  if (!rateLimit.allowed) {
    return Response.json({ error: '注册请求过于频繁，请稍后再试。' }, { status: 429 });
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '请求格式无效。' }, { status: 400 });
  }

  const parsedBody = authCredentialsSchema.safeParse(body);

  if (!parsedBody.success) {
    return Response.json({ error: validationErrorMessage(parsedBody.error) }, { status: 400 });
  }

  const { email, password } = parsedBody.data;

  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        role: 'user',
      },
      select: {
        id: true,
        email: true,
        role: true,
        tokenQuota: true,
        tokenUsed: true,
        createdAt: true,
      },
    });

    return Response.json({ user }, { status: 201 });
  } catch (error) {
    if (error?.code === 'P2002') {
      return Response.json({ error: '注册失败，请确认信息后重试。' }, { status: 409 });
    }

    return Response.json({ error: '注册失败。' }, { status: 500 });
  }
}
