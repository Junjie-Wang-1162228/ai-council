import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function loadZod() {
  try {
    return require('zod');
  } catch (error) {
    if (error?.code !== 'MODULE_NOT_FOUND') {
      throw error;
    }

    return require('next/dist/compiled/zod');
  }
}

const zodModule = loadZod();
const z = zodModule.z || zodModule.default || zodModule;

const passwordMessage = '密码至少 8 位，且必须包含字母和数字。';

export const emailSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toLowerCase() : ''),
  z.string().email('请输入有效邮箱。'),
);

export const passwordSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value : ''),
  z.string()
    .min(8, passwordMessage)
    .regex(/[A-Za-z]/, passwordMessage)
    .regex(/\d/, passwordMessage),
);

export const authCredentialsSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export function validationErrorMessage(error) {
  return error?.issues?.[0]?.message || '输入格式无效。';
}
