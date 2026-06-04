import NextAuth from 'next-auth';

import { authOptions } from '../../../../lib/auth.mjs';
import {
  checkRateLimit,
  loginRateLimiter,
} from '../../../../lib/rate-limit.mjs';
import {
  authCredentialsSchema,
  validationErrorMessage,
} from '../../../../lib/validation.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handler = NextAuth(authOptions);

function isCredentialsCallback(request) {
  return new URL(request.url).pathname.endsWith('/api/auth/callback/credentials');
}

function credentialsCallbackError(request, error, status) {
  const url = new URL('/login', request.url);
  url.searchParams.set('error', error);

  return Response.json({ error, url: url.toString() }, { status });
}

async function readCredentials(request) {
  const contentType = request.headers.get('content-type') || '';

  if (contentType.includes('application/json')) {
    try {
      const body = await request.clone().json();

      return {
        email: body?.email,
        password: body?.password,
      };
    } catch {
      return {};
    }
  }

  try {
    const formData = await request.clone().formData();

    return {
      email: formData.get('email'),
      password: formData.get('password'),
    };
  } catch {
    return {};
  }
}

export const GET = handler;

export async function POST(request, context) {
  if (isCredentialsCallback(request)) {
    const rateLimit = checkRateLimit(loginRateLimiter, request, 'auth:login');

    if (!rateLimit.allowed) {
      return credentialsCallbackError(request, '登录尝试过于频繁，请稍后再试。', 429);
    }

    const credentials = await readCredentials(request);
    const parsedCredentials = authCredentialsSchema.safeParse(credentials);

    if (!parsedCredentials.success) {
      return credentialsCallbackError(
        request,
        validationErrorMessage(parsedCredentials.error),
        400,
      );
    }
  }

  return handler(request, context);
}
