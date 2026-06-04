const supportedProvider = 'deepseek';
const DEFAULT_MAX_TOKENS = 1200;
const DEFAULT_TIMEOUT_MS = 45000;

function requireEnv(name) {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`${name} is required.`);
  }

  return value;
}

function completionsUrl(baseUrl) {
  return `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
}

async function readErrorMessage(response) {
  const fallback = response.statusText || 'request failed';

  try {
    const data = await response.json();
    const message = data?.error?.message || data?.message;

    return typeof message === 'string' && message.trim() ? message.trim() : fallback;
  } catch {
    try {
      const text = await response.text();

      return text.trim() || fallback;
    } catch {
      return fallback;
    }
  }
}

function assistantContent(data) {
  const content = data?.choices?.[0]?.message?.content;

  if (typeof content === 'string') {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') {
          return part;
        }

        if (typeof part?.text === 'string') {
          return part.text;
        }

        return '';
      })
      .join('');
  }

  return '';
}

function normalizePositiveInteger(value, fallback) {
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export async function chat({
  messages,
  model,
  maxTokens = DEFAULT_MAX_TOKENS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('messages must be a non-empty array.');
  }

  const provider = process.env.LLM_PROVIDER?.trim() || supportedProvider;

  if (provider !== supportedProvider) {
    throw new Error(`Unsupported LLM provider: ${provider}`);
  }

  const apiKey = requireEnv('DEEPSEEK_API_KEY');
  const baseUrl = requireEnv('DEEPSEEK_BASE_URL');
  const selectedModel = model?.trim?.() || requireEnv('DEFAULT_MODEL');
  const selectedMaxTokens = normalizePositiveInteger(maxTokens, DEFAULT_MAX_TOKENS);
  const selectedTimeoutMs = normalizePositiveInteger(timeoutMs, DEFAULT_TIMEOUT_MS);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), selectedTimeoutMs);
  let response;

  try {
    response = await fetch(completionsUrl(baseUrl), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: selectedModel,
        max_tokens: selectedMaxTokens,
        messages,
      }),
    });
  } catch (error) {
    if (error?.name === 'AbortError' || controller.signal.aborted) {
      throw new Error(`DeepSeek request timed out after ${selectedTimeoutMs}ms.`);
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const message = await readErrorMessage(response);

    throw new Error(`DeepSeek request failed with status ${response.status}: ${message}`);
  }

  const data = await response.json();

  return {
    content: assistantContent(data),
    tokensIn: data?.usage?.prompt_tokens ?? 0,
    tokensOut: data?.usage?.completion_tokens ?? 0,
    model: data?.model || selectedModel,
  };
}
