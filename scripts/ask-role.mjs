#!/usr/bin/env node

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  askRole,
  ensureDefaultTopic,
} from '../lib/council-engine.mjs';
import { disconnectPrisma, prisma } from '../lib/prisma.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const rolePattern = /^[a-z0-9][a-z0-9-]*$/;

function usage() {
  return [
    'Usage:',
    '  node scripts/ask-role.mjs --email <user@example.com> --role <name> --message "<text>" [--topic-id <id>] [--with-shared]',
    '',
    'Notes:',
    '  --email selects the existing DB user that owns the topic.',
    '  --with-shared only changes outsider behavior; other roles read shared facts by default.',
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    email: undefined,
    role: undefined,
    message: undefined,
    topicId: undefined,
    withShared: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--email') {
      parsed.email = argv[i + 1];
      i += 1;
    } else if (arg === '--role') {
      parsed.role = argv[i + 1];
      i += 1;
    } else if (arg === '--message') {
      parsed.message = argv[i + 1];
      i += 1;
    } else if (arg === '--topic-id') {
      parsed.topicId = argv[i + 1];
      i += 1;
    } else if (arg === '--with-shared') {
      parsed.withShared = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(usage());
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!parsed.email || !parsed.role || !parsed.message) {
    throw new Error('--email, --role, and --message are required.');
  }

  if (!rolePattern.test(parsed.role)) {
    throw new Error('Role must contain only lowercase letters, numbers, and hyphens.');
  }

  return parsed;
}

async function main() {
  const { email, role, message, topicId, withShared } = parseArgs(process.argv.slice(2));
  const user = await prisma.user.findUnique({
    where: {
      email: email.trim().toLowerCase(),
    },
    select: {
      id: true,
    },
  });

  if (!user) {
    throw new Error(`User not found: ${email}`);
  }

  await ensureDefaultTopic(user.id);
  const {
    answer,
    transcriptPath,
    tokensIn,
    tokensOut,
    model,
  } = await askRole({
    userId: user.id,
    role,
    message,
    topicId,
    withShared,
  });

  console.log(answer);
  console.error(`\n[ask-role] wrote DB messages${transcriptPath ? ` and transcript ${path.relative(projectRoot, transcriptPath)}` : ''}.`);
  console.error(`[ask-role] model: ${model}; tokens in/out: ${tokensIn}/${tokensOut}`);
}

main().catch((error) => {
  console.error(`[ask-role] ${error.message}`);
  process.exit(1);
}).finally(async () => {
  await disconnectPrisma();
});
