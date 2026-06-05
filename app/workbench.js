'use client';

import { signOut } from 'next-auth/react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { SHARED_MEMORY_TOKEN_LIMIT } from '../lib/limits.mjs';
import {
  latestUserMessageContent,
  normalizeDispatchRoles,
  nextRoleSelection,
  roleReadsSharedFacts,
  sanitizeMarkdownHref,
} from '../lib/council-ui.mjs';
import { estimateInputTokens } from '../lib/token-estimate.mjs';
import TopicDialog from './workbench-topic-dialog.js';

const roles = [
  {
    value: 'contrarian',
    label: '唱反调者',
    subtitle: 'Contrarian',
    position: '只找漏洞和失败点',
    colorVar: '--role-contrarian',
  },
  {
    value: 'first-principles',
    label: '第一性原理者',
    subtitle: 'First Principles',
    position: '拆掉假设，追问真问题',
    colorVar: '--role-first-principles',
  },
  {
    value: 'expansionist',
    label: '扩张主义者',
    subtitle: 'Expansionist',
    position: '寻找机会、上限和放大路径',
    colorVar: '--role-expansionist',
  },
  {
    value: 'outsider',
    label: '局外人',
    subtitle: 'Outsider',
    position: '默认零背景，只问想当然之处',
    colorVar: '--role-outsider',
  },
];
const secretaryPanel = {
  value: 'secretary',
  label: '秘书',
  subtitle: 'Secretary',
  position: '只整理事实与对话，不替你拍板',
  colorVar: '--secretary',
};

function blankHistories() {
  return Object.fromEntries(roles.map((role) => [role.value, []]));
}

function parseSseEvent(rawEvent) {
  const data = rawEvent
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n');

  return data ? JSON.parse(data) : null;
}

function findSseBoundary(buffer) {
  const match = /\r?\n\r?\n/.exec(buffer);

  if (!match) {
    return null;
  }

  return {
    index: match.index,
    length: match[0].length,
  };
}

async function responseErrorMessage(response) {
  const text = await response.text();

  if (!text) {
    return 'Request failed';
  }

  try {
    const data = JSON.parse(text);
    return data.error || 'Request failed';
  } catch {
    return text;
  }
}

function formatTokenCount(value) {
  return new Intl.NumberFormat('zh-CN').format(Number.isFinite(value) ? value : 0);
}

function formatTimestamp(value) {
  if (!value) {
    return '';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function messageTokenTotal(item) {
  return (Number(item?.tokensIn) || 0) + (Number(item?.tokensOut) || 0);
}

function renderInline(text, keyPrefix) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);

  return parts.map((part, index) => {
    const key = `${keyPrefix}-inline-${index}`;

    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }

    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={key}>{part.slice(1, -1)}</code>;
    }

    const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);

    if (linkMatch) {
      const safeHref = sanitizeMarkdownHref(linkMatch[2]);

      if (!safeHref) {
        return `${linkMatch[1]} (${linkMatch[2]})`;
      }

      return (
        <a key={key} href={safeHref} target="_blank" rel="noreferrer">
          {linkMatch[1]}
        </a>
      );
    }

    return part;
  });
}

function isTableSeparator(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function splitTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function MarkdownContent({ content }) {
  const lines = String(content || '').split(/\r?\n/);
  const blocks = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (!line.trim()) {
      index += 1;
      continue;
    }

    if (line.trim().startsWith('```')) {
      const codeLines = [];
      index += 1;

      while (index < lines.length && !lines[index].trim().startsWith('```')) {
        codeLines.push(lines[index]);
        index += 1;
      }

      index += 1;
      blocks.push(
        <pre key={`code-${index}`}>
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    if (/^#{1,3}\s+/.test(line)) {
      const level = line.match(/^#+/)[0].length;
      const text = line.replace(/^#{1,3}\s+/, '');
      const Heading = `h${level + 1}`;

      blocks.push(
        <Heading key={`heading-${index}`}>
          {renderInline(text, `heading-${index}`)}
        </Heading>,
      );
      index += 1;
      continue;
    }

    if (
      line.includes('|')
      && lines[index + 1]
      && isTableSeparator(lines[index + 1])
    ) {
      const headers = splitTableRow(line);
      const rows = [];
      index += 2;

      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
        rows.push(splitTableRow(lines[index]));
        index += 1;
      }

      blocks.push(
        <div className="markdownTableWrap" key={`table-${index}`}>
          <table>
            <thead>
              <tr>
                {headers.map((cell, cellIndex) => (
                  <th key={`head-${cellIndex}`}>
                    {renderInline(cell, `head-${index}-${cellIndex}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={`row-${rowIndex}`}>
                  {row.map((cell, cellIndex) => (
                    <td key={`cell-${rowIndex}-${cellIndex}`}>
                      {renderInline(cell, `cell-${index}-${rowIndex}-${cellIndex}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items = [];

      while (
        index < lines.length
        && (ordered ? /^\s*\d+\.\s+/.test(lines[index]) : /^\s*[-*+]\s+/.test(lines[index]))
      ) {
        items.push(lines[index].replace(ordered ? /^\s*\d+\.\s+/ : /^\s*[-*+]\s+/, ''));
        index += 1;
      }

      const List = ordered ? 'ol' : 'ul';

      blocks.push(
        <List key={`list-${index}`}>
          {items.map((item, itemIndex) => (
            <li key={`item-${itemIndex}`}>
              {renderInline(item, `list-${index}-${itemIndex}`)}
            </li>
          ))}
        </List>,
      );
      continue;
    }

    if (/^>\s+/.test(line)) {
      const quotes = [];

      while (index < lines.length && /^>\s+/.test(lines[index])) {
        quotes.push(lines[index].replace(/^>\s+/, ''));
        index += 1;
      }

      blocks.push(
        <blockquote key={`quote-${index}`}>
          {quotes.map((quote, quoteIndex) => (
            <p key={`quote-line-${quoteIndex}`}>
              {renderInline(quote, `quote-${index}-${quoteIndex}`)}
            </p>
          ))}
        </blockquote>,
      );
      continue;
    }

    const paragraph = [line.trim()];
    index += 1;

    while (
      index < lines.length
      && lines[index].trim()
      && !/^#{1,3}\s+/.test(lines[index])
      && !/^\s*[-*+]\s+/.test(lines[index])
      && !/^\s*\d+\.\s+/.test(lines[index])
      && !/^>\s+/.test(lines[index])
      && !lines[index].trim().startsWith('```')
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }

    blocks.push(
      <p key={`paragraph-${index}`}>
        {renderInline(paragraph.join(' '), `paragraph-${index}`)}
      </p>,
    );
  }

  return <div className="markdownBody">{blocks}</div>;
}

export default function Workbench({ user }) {
  const [topics, setTopics] = useState([]);
  const [topicId, setTopicId] = useState('');
  const [topicsLoading, setTopicsLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [topicActionError, setTopicActionError] = useState('');
  const [topicDialogMode, setTopicDialogMode] = useState('');
  const [topicTitleDraft, setTopicTitleDraft] = useState('');
  const [role, setRole] = useState('contrarian');
  const [viewMode, setViewMode] = useState('single');
  const [dispatchRoles, setDispatchRoles] = useState(() => roles.map((option) => option.value));
  const [histories, setHistories] = useState(() => blankHistories());
  const [message, setMessage] = useState('');
  const [withShared, setWithShared] = useState(false);
  const [error, setError] = useState('');
  const [roleErrors, setRoleErrors] = useState({});
  const [submittingRoles, setSubmittingRoles] = useState([]);
  const [secretaryInstruction, setSecretaryInstruction] = useState('');
  const [secretarySummary, setSecretarySummary] = useState('');
  const [secretaryPath, setSecretaryPath] = useState('');
  const [secretaryError, setSecretaryError] = useState('');
  const [secretaryLoading, setSecretaryLoading] = useState(false);
  const [usage, setUsage] = useState({
    tokenUsed: 0,
    tokenQuota: 0,
  });
  const [usageError, setUsageError] = useState('');
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  const [sharedBackground, setSharedBackground] = useState('');
  const [backgroundDraft, setBackgroundDraft] = useState('');
  const [backgroundLoading, setBackgroundLoading] = useState(false);
  const [backgroundSaving, setBackgroundSaving] = useState(false);
  const [backgroundError, setBackgroundError] = useState('');
  const [backgroundSavedAt, setBackgroundSavedAt] = useState('');
  const messagesEndRef = useRef(null);
  const abortControllersRef = useRef(new Map());

  const isSecretary = role === secretaryPanel.value;
  const currentTopic = useMemo(
    () => topics.find((topic) => topic.id === topicId) || null,
    [topics, topicId],
  );
  const currentRole = useMemo(
    () => roles.find((option) => option.value === role) || null,
    [role],
  );
  const currentMessages = isSecretary ? [] : histories[role] || [];
  const isLoadingHistory = !isSecretary && historyLoading;
  const isCouncilView = !isSecretary && viewMode === 'council';
  const selectedDispatchRoles = useMemo(
    () => normalizeDispatchRoles(dispatchRoles),
    [dispatchRoles],
  );
  const isSubmitting = submittingRoles.includes(role);
  const anyRoleSubmitting = submittingRoles.length > 0;
  const topicControlsDisabled = topicsLoading
    || historyLoading
    || anyRoleSubmitting
    || secretaryLoading;
  const usageRatio = usage.tokenQuota > 0
    ? Math.min(1, usage.tokenUsed / usage.tokenQuota)
    : 0;
  const activePanel = isSecretary ? secretaryPanel : currentRole;
  const activeColor = `var(${activePanel?.colorVar || '--primary'})`;
  const backgroundDirty = backgroundDraft !== sharedBackground;
  const backgroundTokenEstimate = estimateInputTokens(backgroundDraft);
  const backgroundTooLong = backgroundTokenEstimate > SHARED_MEMORY_TOKEN_LIMIT;

  useEffect(() => {
    let cancelled = false;

    async function loadTopics() {
      setTopicsLoading(true);
      setTopicActionError('');
      setError('');

      try {
        const response = await fetch('/api/topics');
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Topics request failed');
        }

        const nextTopics = Array.isArray(data.topics) ? data.topics : [];

        if (!cancelled) {
          setTopics(nextTopics);
          setTopicId((current) => (
            current && nextTopics.some((topic) => topic.id === current)
              ? current
              : nextTopics[0]?.id || ''
          ));
        }
      } catch (requestError) {
        if (!cancelled) {
          setTopicActionError(requestError.message);
        }
      } finally {
        if (!cancelled) {
          setTopicsLoading(false);
        }
      }
    }

    loadTopics();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadUsage() {
      try {
        const nextUsage = await fetchUsage();

        if (!cancelled) {
          setUsage(nextUsage);
          setUsageError('');
        }
      } catch (requestError) {
        if (!cancelled) {
          setUsageError(requestError.message);
        }
      }
    }

    loadUsage();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (!topicId) {
      setHistories(blankHistories());
      setRoleErrors({});
      setSecretarySummary('');
      setSecretaryPath('');
      setHistoryLoading(false);
      setError('');

      return () => {
        cancelled = true;
      };
    }

    async function loadTopicState() {
      setHistoryLoading(true);
      setError('');
      setRoleErrors({});
      setSecretaryError('');
      setSecretarySummary('');
      setSecretaryPath('');

      try {
        const historyResults = await Promise.all(roles.map(async (option) => {
          const params = new URLSearchParams({
            role: option.value,
            topicId,
          });
          const response = await fetch(`/api/history?${params.toString()}`);
          const data = await response.json();

          if (!response.ok) {
            throw new Error(data.error || 'History request failed');
          }

          return [option.value, Array.isArray(data.messages) ? data.messages : []];
        }));

        const secretaryParams = new URLSearchParams({ topicId });
        const secretaryResponse = await fetch(`/api/secretary?${secretaryParams.toString()}`);
        const secretaryData = await secretaryResponse.json();

        if (!secretaryResponse.ok) {
          throw new Error(secretaryData.error || 'Secretary history request failed');
        }

        if (!cancelled) {
          setHistories(Object.fromEntries(historyResults));
          setSecretarySummary(secretaryData.summary || '');
          setSecretaryPath(secretaryData.sessionPath || '');
        }
      } catch (requestError) {
        if (!cancelled) {
          setError(requestError.message);
          setSecretaryError(requestError.message);
        }
      } finally {
        if (!cancelled) {
          setHistoryLoading(false);
        }
      }
    }

    loadTopicState();

    return () => {
      cancelled = true;
    };
  }, [topicId]);

  useEffect(() => {
    let cancelled = false;

    if (!topicId) {
      setSharedBackground('');
      setBackgroundDraft('');
      setBackgroundError('');
      setBackgroundSavedAt('');
      setBackgroundLoading(false);

      return () => {
        cancelled = true;
      };
    }

    async function loadSharedBackground() {
      setBackgroundLoading(true);
      setBackgroundError('');

      try {
        const response = await fetch(`/api/topics/${encodeURIComponent(topicId)}/shared-memory`);
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || '读取项目背景失败');
        }

        if (!cancelled) {
          setSharedBackground(data.content || '');
          setBackgroundDraft(data.content || '');
          setBackgroundSavedAt('');
        }
      } catch (requestError) {
        if (!cancelled) {
          setBackgroundError(requestError.message);
        }
      } finally {
        if (!cancelled) {
          setBackgroundLoading(false);
        }
      }
    }

    loadSharedBackground();

    return () => {
      cancelled = true;
    };
  }, [topicId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'end' });
  }, [currentMessages, role, error]);

  useEffect(() => () => {
    abortControllersRef.current.forEach((controller) => controller.abort());
    abortControllersRef.current.clear();
  }, []);

  function selectTopic(nextTopicId) {
    if (topicControlsDisabled || nextTopicId === topicId) {
      return;
    }

    setTopicId(nextTopicId);
    setTopicActionError('');
    setError('');
  }

  async function refreshTopics(preferredTopicId = '') {
    setTopicsLoading(true);
    setTopicActionError('');

    try {
      const response = await fetch('/api/topics');
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Topics request failed');
      }

      const nextTopics = Array.isArray(data.topics) ? data.topics : [];
      const nextTopicId = preferredTopicId
        && nextTopics.some((topic) => topic.id === preferredTopicId)
        ? preferredTopicId
        : nextTopics[0]?.id || '';

      setTopics(nextTopics);
      setTopicId(nextTopicId);
    } catch (requestError) {
      setTopicActionError(requestError.message);
    } finally {
      setTopicsLoading(false);
    }
  }

  async function fetchUsage() {
    const response = await fetch('/api/usage');
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || '读取用量失败');
    }

    return {
      tokenUsed: Number(data.tokenUsed) || 0,
      tokenQuota: Number(data.tokenQuota) || 0,
    };
  }

  async function refreshUsage() {
    try {
      setUsage(await fetchUsage());
      setUsageError('');
    } catch (requestError) {
      setUsageError(requestError.message);
    }
  }

  function openTopicDialog(mode) {
    if (topicControlsDisabled) {
      return;
    }

    if ((mode === 'rename' || mode === 'delete') && !topicId) {
      return;
    }

    setTopicActionError('');
    setTopicDialogMode(mode);
    setTopicTitleDraft(mode === 'create' ? '' : currentTopic?.title || '');
  }

  function closeTopicDialog() {
    if (topicsLoading) {
      return;
    }

    setTopicDialogMode('');
    setTopicTitleDraft('');
    setTopicActionError('');
  }

  async function handleTopicDialogSubmit(event) {
    event.preventDefault();

    if (topicControlsDisabled || !topicDialogMode) {
      return;
    }

    const trimmedTitle = topicTitleDraft.trim();

    if ((topicDialogMode === 'create' || topicDialogMode === 'rename') && !trimmedTitle) {
      setTopicActionError('请输入话题标题。');
      return;
    }

    if ((topicDialogMode === 'rename' || topicDialogMode === 'delete') && !topicId) {
      return;
    }

    setTopicsLoading(true);
    setTopicActionError('');

    try {
      if (topicDialogMode === 'create') {
        const response = await fetch('/api/topics', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ title: trimmedTitle }),
        });
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Create topic request failed');
        }

        await refreshTopics(data.topic?.id || '');
      } else if (topicDialogMode === 'rename') {
        const response = await fetch(`/api/topics/${encodeURIComponent(topicId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ title: trimmedTitle }),
        });
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Rename topic request failed');
        }

        await refreshTopics(data.topic?.id || topicId);
      } else if (topicDialogMode === 'delete') {
        const response = await fetch(`/api/topics/${encodeURIComponent(topicId)}`, {
          method: 'DELETE',
        });
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Delete topic request failed');
        }

        await refreshTopics();
      }

      setTopicDialogMode('');
      setTopicTitleDraft('');
    } catch (requestError) {
      setTopicActionError(requestError.message);
    } finally {
      setTopicsLoading(false);
    }
  }

  function selectRole(nextRole) {
    setRole(nextRole);
    setError('');

    if (nextRole !== 'outsider') {
      setWithShared(false);
    }
  }

  function appendMessage(targetRole, nextMessage) {
    setHistories((current) => ({
      ...current,
      [targetRole]: [...(current[targetRole] || []), nextMessage],
    }));
  }

  function appendAgentDelta(targetRole, timestamp, textChunk) {
    if (!textChunk) {
      return;
    }

    setHistories((current) => {
      const messages = current[targetRole] || [];
      const nextMessages = [...messages];

      for (let index = nextMessages.length - 1; index >= 0; index -= 1) {
        const item = nextMessages[index];

        if (item.speaker === 'agent' && item.timestamp === timestamp) {
          nextMessages[index] = {
            ...item,
            content: `${item.content || ''}${textChunk}`,
          };

          return {
            ...current,
            [targetRole]: nextMessages,
          };
        }
      }

      return current;
    });
  }

  function updateAgentMessage(targetRole, timestamp, patch) {
    setHistories((current) => {
      const messages = current[targetRole] || [];
      const nextMessages = messages.map((item) => (
        item.speaker === 'agent' && item.timestamp === timestamp
          ? { ...item, ...patch }
          : item
      ));

      return {
        ...current,
        [targetRole]: nextMessages,
      };
    });
  }

  function removeEmptyAgentMessage(targetRole, timestamp) {
    setHistories((current) => {
      const messages = current[targetRole] || [];
      const nextMessages = messages.filter((item) => !(
        item.speaker === 'agent'
        && item.timestamp === timestamp
        && !item.content
      ));

      if (nextMessages.length === messages.length) {
        return current;
      }

      return {
        ...current,
        [targetRole]: nextMessages,
      };
    });
  }

  function setRoleSubmitting(targetRole, running) {
    setSubmittingRoles((current) => {
      if (running) {
        return current.includes(targetRole) ? current : [...current, targetRole];
      }

      return current.filter((value) => value !== targetRole);
    });
  }

  function setRoleError(targetRole, nextError) {
    setRoleErrors((current) => {
      if (!nextError) {
        const { [targetRole]: _removed, ...rest } = current;
        return rest;
      }

      return {
        ...current,
        [targetRole]: nextError,
      };
    });
  }

  async function sendMessageToRole(targetRole, trimmedMessage, targetTopicId) {
    const timestamp = new Date().toISOString();
    const agentTimestamp = new Date().toISOString();
    const controller = new AbortController();

    setRoleError(targetRole, '');
    setRoleSubmitting(targetRole, true);
    abortControllersRef.current.set(targetRole, controller);
    appendMessage(targetRole, {
      speaker: 'user',
      role: 'user',
      content: trimmedMessage,
      timestamp,
    });
    appendMessage(targetRole, {
      speaker: 'agent',
      role: targetRole,
      content: '',
      timestamp: agentTimestamp,
    });

    try {
      const response = await fetch('/api/ask-stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          role: targetRole,
          message: trimmedMessage,
          topicId: targetTopicId,
          withShared: roleReadsSharedFacts(targetRole, withShared),
        }),
      });

      if (!response.ok) {
        throw new Error(await responseErrorMessage(response));
      }

      if (!response.body) {
        throw new Error('Streaming response is unavailable.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finished = false;

      while (!finished) {
        const { value, done } = await reader.read();
        finished = done;
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });

        let boundary = findSseBoundary(buffer);
        while (boundary) {
          const rawEvent = buffer.slice(0, boundary.index);
          buffer = buffer.slice(boundary.index + boundary.length);

          const payload = parseSseEvent(rawEvent);

          if (payload?.type === 'delta') {
            appendAgentDelta(targetRole, agentTimestamp, payload.text || '');
          } else if (payload?.type === 'done') {
            updateAgentMessage(targetRole, agentTimestamp, {
              tokensIn: Number(payload.tokensIn) || 0,
              tokensOut: Number(payload.tokensOut) || 0,
            });
          } else if (payload?.type === 'error') {
            throw new Error(payload.error || 'Request failed');
          }

          boundary = findSseBoundary(buffer);
        }
      }

      if (buffer.trim()) {
        const payload = parseSseEvent(buffer);

        if (payload?.type === 'delta') {
          appendAgentDelta(targetRole, agentTimestamp, payload.text || '');
        } else if (payload?.type === 'done') {
          updateAgentMessage(targetRole, agentTimestamp, {
            tokensIn: Number(payload.tokensIn) || 0,
            tokensOut: Number(payload.tokensOut) || 0,
          });
        } else if (payload?.type === 'error') {
          throw new Error(payload.error || 'Request failed');
        }
      }
    } catch (requestError) {
      const errorMessage = requestError?.name === 'AbortError'
        ? '已停止生成。'
        : requestError.message;

      removeEmptyAgentMessage(targetRole, agentTimestamp);
      setRoleError(targetRole, errorMessage);

      if (targetRole === role) {
        setError(errorMessage);
      }

      throw new Error(errorMessage);
    } finally {
      if (abortControllersRef.current.get(targetRole) === controller) {
        abortControllersRef.current.delete(targetRole);
      }
      setRoleSubmitting(targetRole, false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const trimmedMessage = message.trim();
    if (isSecretary || !topicId || !trimmedMessage || anyRoleSubmitting || isLoadingHistory) {
      return;
    }

    const targetTopicId = topicId;
    const targetRoles = isCouncilView ? selectedDispatchRoles : [role];

    setMessage('');
    setError('');

    const results = await Promise.allSettled(
      targetRoles.map((targetRole) => sendMessageToRole(
        targetRole,
        trimmedMessage,
        targetTopicId,
      )),
    );

    if (results.some((result) => result.status === 'rejected')) {
      setError('部分角色请求失败，请查看对应角色列。');
    }

    await refreshUsage();
  }

  async function handleSecretarySubmit(event) {
    event.preventDefault();

    if (secretaryLoading || !topicId) {
      return;
    }

    const targetTopicId = topicId;

    setSecretaryLoading(true);
    setSecretaryError('');
    setSecretaryPath('');

    try {
      const response = await fetch('/api/secretary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          instruction: secretaryInstruction,
          topicId: targetTopicId,
        }),
      });

      if (!response.ok) {
        throw new Error(await responseErrorMessage(response));
      }

      const data = await response.json();
      setSecretarySummary(data.summary || '');
      setSecretaryPath(data.sessionPath || '');
      await refreshUsage();
    } catch (requestError) {
      setSecretaryError(requestError.message);
    } finally {
      setSecretaryLoading(false);
    }
  }

  async function handleSaveBackground(event) {
    event.preventDefault();

    if (!topicId || backgroundSaving) {
      return;
    }

    if (backgroundTooLong) {
      setBackgroundError(`共享背景过长，请控制在 ${formatTokenCount(SHARED_MEMORY_TOKEN_LIMIT)} 个估算 token 内。`);
      return;
    }

    setBackgroundSaving(true);
    setBackgroundError('');

    try {
      const response = await fetch(`/api/topics/${encodeURIComponent(topicId)}/shared-memory`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          content: backgroundDraft,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || '保存项目背景失败');
      }

      setSharedBackground(data.content || '');
      setBackgroundDraft(data.content || '');
      setBackgroundSavedAt(data.updatedAt || new Date().toISOString());
    } catch (requestError) {
      setBackgroundError(requestError.message);
    } finally {
      setBackgroundSaving(false);
    }
  }

  function handleComposerKeyDown(event) {
    // 微信式：回车直接发送；Shift+回车换行；中文输入法组词中的回车不发送
    if (
      event.key === 'Enter'
      && !event.shiftKey
      && !event.nativeEvent?.isComposing
    ) {
      event.preventDefault();
      handleSubmit(event);
    }
  }

  function toggleDispatchRole(targetRole) {
    setDispatchRoles((current) => nextRoleSelection(current, targetRole));
  }

  function stopRole(targetRole) {
    abortControllersRef.current.get(targetRole)?.abort();
  }

  function stopAllRoles() {
    submittingRoles.forEach((targetRole) => stopRole(targetRole));
  }

  async function retryRole(targetRole) {
    const retryMessage = latestUserMessageContent(histories[targetRole]);

    if (!retryMessage || !topicId || submittingRoles.includes(targetRole)) {
      return;
    }

    setError('');

    try {
      await sendMessageToRole(targetRole, retryMessage, topicId);
      await refreshUsage();
    } catch {
      // sendMessageToRole already places the error on the matching role column.
    }
  }

  function followUpRole(targetRole) {
    selectRole(targetRole);
    setViewMode('single');
  }

  function renderMessagesForRole(targetRole, {
    compact = false,
    includeAnchor = false,
  } = {}) {
    const roleOption = roles.find((option) => option.value === targetRole);
    const roleMessages = histories[targetRole] || [];
    const roleSubmitting = submittingRoles.includes(targetRole);
    const roleError = roleErrors[targetRole];
    const retryMessage = latestUserMessageContent(roleMessages);

    return (
      <>
        {isLoadingHistory && roleMessages.length === 0 ? (
          <div className="emptyState">正在读取历史</div>
        ) : null}

        {!isLoadingHistory && roleMessages.length === 0 ? (
          <div className="emptyState">暂无对话</div>
        ) : null}

        {roleMessages.map((item, index) => {
          const fromUser = item.speaker === 'user';
          const tokenTotal = messageTokenTotal(item);

          return (
            <article
              key={`${targetRole}-${item.timestamp}-${item.speaker}-${index}`}
              className={`messageBubble ${fromUser ? 'fromUser' : 'fromAgent'}${compact ? ' compact' : ''}`}
            >
              <div className="messageMeta">
                <span>{fromUser ? '用户' : roleOption?.label}</span>
                {item.timestamp ? <time>{formatTimestamp(item.timestamp)}</time> : null}
              </div>
              <div className="messageText">
                {item.content ? (
                  fromUser ? (
                    <p>{item.content}</p>
                  ) : (
                    <MarkdownContent content={item.content} />
                  )
                ) : item.speaker === 'agent' && roleSubmitting ? (
                  <span className="thinkingIndicator">
                    {roleOption?.label}正在思考
                    <span className="thinkingDots"><i /><i /><i /></span>
                  </span>
                ) : null}
              </div>

              {!fromUser ? (
                <footer className="messageTokens">
                  · {tokenTotal > 0 ? `${formatTokenCount(tokenTotal)} tokens` : 'token 计算中'}
                </footer>
              ) : null}
            </article>
          );
        })}

        {roleError ? (
          <div className="errorState roleErrorPanel">
            <span>{roleError}</span>
            {retryMessage ? (
              <button
                type="button"
                className="secondaryButton compact"
                disabled={roleSubmitting}
                onClick={() => retryRole(targetRole)}
              >
                重试
              </button>
            ) : null}
          </div>
        ) : null}
        {includeAnchor ? <div ref={messagesEndRef} /> : null}
      </>
    );
  }

  return (
    <main className="workbenchShell" style={{ '--active-role-color': activeColor }}>
      <header className="globalTopbar">
        <a className="topbarBrand" href="/">AI 会议</a>

        <div className="topicCluster">
          <label className="topicPicker">
            <span>话题</span>
            <select
              value={topicId}
              disabled={topicControlsDisabled || topics.length === 0}
              onChange={(event) => selectTopic(event.target.value)}
            >
              {topics.length === 0 ? (
                <option value="">{topicsLoading ? '读取中' : '暂无话题'}</option>
              ) : null}
              {topics.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.title}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="iconButton"
            disabled={topicControlsDisabled}
            onClick={() => openTopicDialog('create')}
            title="新建话题"
            aria-label="新建话题"
          >
            +
          </button>

          <button
            type="button"
            className="iconButton"
            disabled={topicControlsDisabled || !topicId}
            onClick={() => openTopicDialog('rename')}
            title="重命名当前话题"
            aria-label="重命名当前话题"
          >
            改
          </button>

          <button
            type="button"
            className="iconButton danger"
            disabled={topicControlsDisabled || !topicId}
            onClick={() => openTopicDialog('delete')}
            title="删除当前话题"
            aria-label="删除当前话题"
          >
            ×
          </button>

          <button
            type="button"
            className="secondaryButton compact"
            disabled={!topicId}
            onClick={() => setBackgroundOpen(true)}
          >
            项目背景
          </button>
        </div>

        {topicActionError ? <div className="topicError">{topicActionError}</div> : null}

        <div className={`usageMeter${usageRatio >= 0.9 ? ' danger' : ''}`}>
          <span>
            {usageError
              ? usageError
              : `已用 ${formatTokenCount(usage.tokenUsed)} / 配额 ${formatTokenCount(usage.tokenQuota)} token`}
          </span>
          <div className="usageTrack" aria-hidden="true">
            <i style={{ width: `${Math.round(usageRatio * 100)}%` }} />
          </div>
        </div>

        <div className="accountCluster">
          {user?.role === 'admin' ? <a href="/admin">后台</a> : null}
          <span>{user?.email || '已登录'}</span>
          <button
            type="button"
            className="secondaryButton compact"
            onClick={() => signOut({ callbackUrl: '/login' })}
          >
            退出
          </button>
        </div>
      </header>

      <aside className="roleSidebar" aria-label="角色列表">
        <nav className="roleList">
          {roles.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`roleTab${role === option.value ? ' active' : ''}`}
              style={{ '--role-color': `var(${option.colorVar})` }}
              onClick={() => selectRole(option.value)}
              aria-current={role === option.value ? 'page' : undefined}
            >
              <i aria-hidden="true" />
              <span>{option.label}</span>
              <small>{option.subtitle}</small>
            </button>
          ))}

          <div className="roleDivider" />

          <button
            type="button"
            className={`roleTab secretaryRole${isSecretary ? ' active' : ''}`}
            style={{ '--role-color': 'var(--secretary)' }}
            onClick={() => selectRole(secretaryPanel.value)}
            aria-current={isSecretary ? 'page' : undefined}
          >
            <i aria-hidden="true" />
            <span>{secretaryPanel.label}</span>
            <small>{secretaryPanel.subtitle}</small>
          </button>
        </nav>
      </aside>

      <section className={`chatPanel${isSecretary ? ' secretaryPanel' : ''}`}>
        <header className="roleHeader">
          <div>
            <span>{isCouncilView ? 'Council View' : activePanel?.subtitle}</span>
            <h1>{isCouncilView ? '四角色并排会议' : activePanel?.label}</h1>
            <p>{isCouncilView ? '同一问题独立分发给多个角色，角色之间仍然互不读取。' : activePanel?.position}</p>
          </div>

          {!isSecretary ? (
              <div className="roleHeaderActions">
                {isSubmitting ? (
                  <button
                    type="button"
                    className="secondaryButton compact danger"
                    onClick={() => stopRole(role)}
                  >
                    停止
                  </button>
                ) : null}
                <div className="viewSwitch" role="tablist" aria-label="视图切换">
                <button
                  type="button"
                  className={viewMode === 'single' ? 'active' : ''}
                  onClick={() => setViewMode('single')}
                >
                  单聊
                </button>
                <button
                  type="button"
                  className={viewMode === 'council' ? 'active' : ''}
                  onClick={() => setViewMode('council')}
                >
                  会议
                </button>
              </div>

              {(role === 'outsider' || isCouncilView) ? (
                <label className="sharedToggle">
                  <input
                    type="checkbox"
                    checked={withShared}
                    onChange={(event) => setWithShared(event.target.checked)}
                  />
                  <span>{isCouncilView ? '局外人读取共享背景' : '读取共享背景'}</span>
                </label>
              ) : null}
            </div>
          ) : null}
        </header>

        {isSecretary ? (
          <div className="secretaryWorkspace" aria-live="polite">
            <form className="secretaryComposer" onSubmit={handleSecretarySubmit}>
              <div>
                <h2>生成会议纪要</h2>
                <p>秘书只整理全部对话，不把观点写回共享背景。</p>
              </div>
              <label htmlFor="secretaryInstruction">整理指令</label>
              <textarea
                id="secretaryInstruction"
                value={secretaryInstruction}
                onChange={(event) => setSecretaryInstruction(event.target.value)}
                placeholder="可选：例如按风险/机会/困惑整理，或突出分歧点"
                rows={6}
              />
              <button
                className="primaryButton"
                type="submit"
                disabled={secretaryLoading || historyLoading || !topicId}
              >
                {secretaryLoading ? '生成中...' : '生成会议纪要'}
              </button>
            </form>

            <div className="summaryPanel">
              <div className="panelTitleRow">
                <div>
                  <h2>纪要</h2>
                  {secretaryPath ? <p>已存档</p> : <p>Markdown 渲染预览</p>}
                </div>
                {secretarySummary ? (
                  <button
                    type="button"
                    className="secondaryButton compact"
                    onClick={() => navigator.clipboard?.writeText(secretarySummary)}
                  >
                    复制
                  </button>
                ) : null}
              </div>

              {secretaryError ? <div className="errorState">{secretaryError}</div> : null}

              {secretaryPath ? (
                <div className="sessionPath">
                  <span>存档路径</span>
                  <code>{secretaryPath}</code>
                </div>
              ) : null}

              {secretarySummary ? (
                <MarkdownContent content={secretarySummary} />
              ) : (
                <div className="emptyState">暂无会议纪要</div>
              )}
            </div>
          </div>
        ) : isCouncilView ? (
          <>
            <div className="dispatchPanel">
              <div>
                <h2>分发给</h2>
                <p>同一条消息会分别发送给勾选角色；每个角色仍只读取自己的上下文。</p>
              </div>
              <div className="dispatchRolePicker" aria-label="选择分发角色">
                {roles.map((option) => (
                  <label
                    key={option.value}
                    className="dispatchRoleOption"
                    style={{ '--role-color': `var(${option.colorVar})` }}
                  >
                    <input
                      type="checkbox"
                      checked={selectedDispatchRoles.includes(option.value)}
                      disabled={anyRoleSubmitting}
                      onChange={() => toggleDispatchRole(option.value)}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
              {anyRoleSubmitting ? (
                <button
                  type="button"
                  className="secondaryButton compact danger"
                  onClick={stopAllRoles}
                >
                  停止全部
                </button>
              ) : null}
            </div>

            <div className="councilGrid" aria-live="polite">
              {roles.map((option) => {
                const roleSubmitting = submittingRoles.includes(option.value);

                return (
                  <article
                    key={option.value}
                    className="councilColumn"
                    style={{
                      '--active-role-color': `var(${option.colorVar})`,
                      '--role-color': `var(${option.colorVar})`,
                    }}
                  >
                    <header className="councilColumnHeader">
                      <div>
                        <span>{option.subtitle}</span>
                        <h2>{option.label}</h2>
                        <p>{option.position}</p>
                      </div>
                      <div className="councilColumnActions">
                        {roleSubmitting ? (
                          <button
                            type="button"
                            className="secondaryButton compact danger"
                            onClick={() => stopRole(option.value)}
                          >
                            停止
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="secondaryButton compact"
                          disabled={roleSubmitting}
                          onClick={() => followUpRole(option.value)}
                        >
                          追问
                        </button>
                      </div>
                    </header>

                    <div className="councilColumnScroll">
                      {roleSubmitting && (!histories[option.value] || histories[option.value].length === 0) ? (
                        <div className="emptyState">正在等待回应</div>
                      ) : null}
                      {renderMessagesForRole(option.value, { compact: true })}
                    </div>
                  </article>
                );
              })}
            </div>

            {error ? <div className="councilError">{error}</div> : null}

            <form className="composer councilComposer" onSubmit={handleSubmit}>
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                onKeyDown={handleComposerKeyDown}
                placeholder="输入一个问题，一键分发给勾选角色（回车发送，Shift+回车换行）"
                rows={3}
              />
              <button
                className="primaryButton"
                type="submit"
                disabled={anyRoleSubmitting || isLoadingHistory || !topicId || !message.trim()}
              >
                {anyRoleSubmitting ? '分发中...' : `分发 ${selectedDispatchRoles.length}`}
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="chatScroll" aria-live="polite">
              {renderMessagesForRole(role, { includeAnchor: true })}
              {error && !roleErrors[role] ? <div className="errorState">{error}</div> : null}
            </div>

            <form className="composer" onSubmit={handleSubmit}>
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                onKeyDown={handleComposerKeyDown}
                placeholder={`发送给${currentRole?.label}：回车发送，Shift+回车换行`}
                rows={3}
              />
              <button
                className="primaryButton"
                type="submit"
                disabled={anyRoleSubmitting || isLoadingHistory || !topicId || !message.trim()}
              >
                {isSubmitting ? '发送中...' : '发送'}
              </button>
            </form>
          </>
        )}
      </section>

      {backgroundOpen ? (
        <div className="backgroundBackdrop" role="presentation">
          <aside className="backgroundPanel" aria-labelledby="background-title">
            <div className="panelTitleRow">
              <div>
                <span>当前话题</span>
                <h2 id="background-title">{currentTopic?.title || '项目背景'}</h2>
              </div>
              <button
                type="button"
                className="iconButton"
                onClick={() => setBackgroundOpen(false)}
                aria-label="关闭项目背景"
                title="关闭"
              >
                ×
              </button>
            </div>

            <form className="backgroundForm" onSubmit={handleSaveBackground}>
              <label htmlFor="sharedBackground">共享背景</label>
              <textarea
                id="sharedBackground"
                value={backgroundDraft}
                disabled={backgroundLoading || backgroundSaving}
                onChange={(event) => setBackgroundDraft(event.target.value)}
                placeholder="只写事实、约束、已定背景。不要写角色观点或会议纪要。"
                rows={14}
              />
              <p>
                背景只在当前话题内共享，角色会读取它（局外人除外）。请只保存事实型背景，避免污染角色视角。
              </p>
              <p className={`limitState${backgroundTooLong ? ' danger' : ''}`}>
                估算 {formatTokenCount(backgroundTokenEstimate)} / {formatTokenCount(SHARED_MEMORY_TOKEN_LIMIT)} token
              </p>

              {backgroundError ? <div className="errorState">{backgroundError}</div> : null}
              {backgroundSavedAt ? (
                <div className="savedState">已保存 {formatTimestamp(backgroundSavedAt)}</div>
              ) : null}

              <div className="backgroundActions">
                <button
                  type="button"
                  className="secondaryButton"
                  onClick={() => setBackgroundOpen(false)}
                >
                  关闭
                </button>
                <button
                  className="primaryButton"
                  type="submit"
                  disabled={!topicId || backgroundLoading || backgroundSaving || !backgroundDirty || backgroundTooLong}
                >
                  {backgroundSaving ? '保存中...' : '保存背景'}
                </button>
              </div>
            </form>
          </aside>
        </div>
      ) : null}

      <TopicDialog
        mode={topicDialogMode}
        titleDraft={topicTitleDraft}
        currentTopicTitle={currentTopic?.title || ''}
        busy={topicsLoading}
        error={topicActionError}
        onTitleChange={setTopicTitleDraft}
        onClose={closeTopicDialog}
        onSubmit={handleTopicDialogSubmit}
      />
    </main>
  );
}
