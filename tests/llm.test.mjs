import assert from 'node:assert/strict';
import test from 'node:test';

import { chat } from '../lib/llm.mjs';

const originalFetch = globalThis.fetch;

function withEnv(overrides, fn) {
  const originalValues = new Map();

  for (const key of Object.keys(overrides)) {
    originalValues.set(key, process.env[key]);
    process.env[key] = overrides[key];
  }

  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [key, value] of originalValues.entries()) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
      globalThis.fetch = originalFetch;
    });
}

test('chat posts to DeepSeek-compatible completions API and returns content with token usage', async () => {
  const calls = [];

  await withEnv(
    {
      DEEPSEEK_API_KEY: 'test-api-key',
      DEEPSEEK_BASE_URL: 'https://deepseek.example/v1/',
      DEFAULT_MODEL: 'deepseek-chat',
    },
    async () => {
      globalThis.fetch = async (url, options) => {
        calls.push({
          url,
          options,
        });

        return new Response(JSON.stringify({
          model: 'deepseek-chat',
          choices: [
            {
              message: {
                content: 'DeepSeek answer',
              },
            },
          ],
          usage: {
            prompt_tokens: 12,
            completion_tokens: 7,
          },
        }), {
          status: 200,
          headers: {
            'content-type': 'application/json',
          },
        });
      };

      const result = await chat({
        messages: [
          { role: 'system', content: 'System context' },
          { role: 'user', content: 'User question' },
        ],
      });

      assert.deepEqual(result, {
        content: 'DeepSeek answer',
        tokensIn: 12,
        tokensOut: 7,
        model: 'deepseek-chat',
      });
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, 'https://deepseek.example/v1/chat/completions');
      assert.equal(calls[0].options.method, 'POST');
      assert.equal(calls[0].options.headers.Authorization, 'Bearer test-api-key');
      assert.equal(calls[0].options.headers['Content-Type'], 'application/json');
      assert.deepEqual(JSON.parse(calls[0].options.body), {
        model: 'deepseek-chat',
        max_tokens: 1200,
        messages: [
          { role: 'system', content: 'System context' },
          { role: 'user', content: 'User question' },
        ],
      });
    },
  );
});

test('chat lets callers override the model and reports non-200 errors without secrets', async () => {
  await withEnv(
    {
      DEEPSEEK_API_KEY: 'secret-key-that-must-not-appear',
      DEEPSEEK_BASE_URL: 'https://deepseek.example',
      DEFAULT_MODEL: 'deepseek-chat',
    },
    async () => {
      globalThis.fetch = async (_url, options) => new Response(JSON.stringify({
        error: {
          message: `bad request for ${JSON.parse(options.body).model}`,
        },
      }), {
        status: 400,
        headers: {
          'content-type': 'application/json',
        },
      });

      await assert.rejects(
        chat({
          model: 'deepseek-reasoner',
          messages: [{ role: 'user', content: 'Question' }],
        }),
        (error) => {
          assert.match(error.message, /DeepSeek request failed with status 400/);
          assert.match(error.message, /deepseek-reasoner/);
          assert.doesNotMatch(error.message, /secret-key-that-must-not-appear/);
          return true;
        },
      );
    },
  );
});

test('chat aborts DeepSeek requests that exceed the timeout', async () => {
  await withEnv(
    {
      DEEPSEEK_API_KEY: 'timeout-secret-must-not-leak',
      DEEPSEEK_BASE_URL: 'https://deepseek.example',
      DEFAULT_MODEL: 'deepseek-chat',
    },
    async () => {
      let observedSignal;

      globalThis.fetch = async (_url, options) => {
        observedSignal = options.signal;

        return new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => {
            const error = new Error('The operation was aborted.');
            error.name = 'AbortError';
            reject(error);
          });
        });
      };

      await assert.rejects(
        chat({
          messages: [{ role: 'user', content: 'Question' }],
          timeoutMs: 1,
        }),
        (error) => {
          assert.match(error.message, /DeepSeek request timed out after 1ms/);
          assert.doesNotMatch(error.message, /timeout-secret-must-not-leak/);
          return true;
        },
      );
      assert.equal(observedSignal.aborted, true);
    },
  );
});
