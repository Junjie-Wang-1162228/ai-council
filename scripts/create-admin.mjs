import bcrypt from 'bcryptjs';

import { disconnectPrisma, prisma } from '../lib/prisma.mjs';
import {
  emailSchema,
  passwordSchema,
  validationErrorMessage,
} from '../lib/validation.mjs';

const adminTokenQuota = 10_000_000;

function parseArgs(argv) {
  const result = {};

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (!arg.startsWith('--')) {
      continue;
    }

    const rawFlag = arg.slice(2);
    const equalsIndex = rawFlag.indexOf('=');
    const rawKey = equalsIndex === -1 ? rawFlag : rawFlag.slice(0, equalsIndex);
    const inlineValue = equalsIndex === -1 ? undefined : rawFlag.slice(equalsIndex + 1);
    const nextValue = argv[index + 1];

    if (inlineValue !== undefined) {
      result[rawKey] = inlineValue;
    } else if (nextValue && !nextValue.startsWith('--')) {
      result[rawKey] = nextValue;
      index += 1;
    } else {
      result[rawKey] = true;
    }
  }

  return result;
}

function usage() {
  return [
    '用法：node scripts/create-admin.mjs --email admin@example.com --password <安全密码>',
    '说明：如果邮箱已存在，可省略 --password 只提升为管理员；提供 --password 时会重置密码。',
  ].join('\n');
}

function parseEmail(value) {
  const parsed = emailSchema.safeParse(value);

  if (!parsed.success) {
    throw new Error(validationErrorMessage(parsed.error));
  }

  return parsed.data;
}

function parsePassword(value) {
  const parsed = passwordSchema.safeParse(value);

  if (!parsed.success) {
    throw new Error(validationErrorMessage(parsed.error));
  }

  return parsed.data;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const email = parseEmail(args.email);
  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true },
  });

  if (!existingUser && !args.password) {
    throw new Error(`创建新管理员必须提供 --password。\n${usage()}`);
  }

  const updateData = {
    role: 'admin',
    tokenQuota: adminTokenQuota,
    banned: false,
  };

  if (args.password) {
    const password = parsePassword(args.password);

    updateData.passwordHash = await bcrypt.hash(password, 12);
  }

  if (existingUser) {
    const user = await prisma.user.update({
      where: { email },
      data: updateData,
      select: {
        email: true,
        role: true,
        tokenQuota: true,
      },
    });

    console.log(`管理员已更新：${user.email}，角色：${user.role}，配额：${user.tokenQuota}。`);
    console.log(args.password ? '密码已重置。' : '密码未修改。');
    return;
  }

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: updateData.passwordHash,
      role: 'admin',
      tokenQuota: adminTokenQuota,
      banned: false,
    },
    select: {
      email: true,
      role: true,
      tokenQuota: true,
    },
  });

  console.log(`管理员已创建：${user.email}，角色：${user.role}，配额：${user.tokenQuota}。`);
}

main()
  .catch((error) => {
    console.error(error?.message || '创建管理员失败。');
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectPrisma();
  });
