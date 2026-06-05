import test from 'node:test';
import assert from 'node:assert/strict';

import {
  latestUserMessageContent,
  normalizeDispatchRoles,
  nextRoleSelection,
  roleReadsSharedFacts,
  sanitizeMarkdownHref,
} from '../lib/council-ui.mjs';

test('normalizeDispatchRoles keeps only known roles and removes duplicates', () => {
  assert.deepEqual(
    normalizeDispatchRoles(['outsider', 'contrarian', 'outsider', 'secretary', 'bad']),
    ['outsider', 'contrarian'],
  );
});

test('nextRoleSelection does not allow clearing the final selected role', () => {
  assert.deepEqual(nextRoleSelection(['contrarian'], 'contrarian'), ['contrarian']);
  assert.deepEqual(nextRoleSelection(['contrarian'], 'outsider'), ['contrarian', 'outsider']);
  assert.deepEqual(nextRoleSelection(['contrarian', 'outsider'], 'contrarian'), ['outsider']);
});

test('roleReadsSharedFacts keeps outsider zero-background unless explicitly enabled', () => {
  assert.equal(roleReadsSharedFacts('contrarian', false), false);
  assert.equal(roleReadsSharedFacts('contrarian', true), false);
  assert.equal(roleReadsSharedFacts('outsider', false), false);
  assert.equal(roleReadsSharedFacts('outsider', true), true);
});

test('sanitizeMarkdownHref only allows explicit safe link protocols', () => {
  assert.equal(sanitizeMarkdownHref('https://example.com/path?q=1'), 'https://example.com/path?q=1');
  assert.equal(sanitizeMarkdownHref('http://example.com'), 'http://example.com');
  assert.equal(sanitizeMarkdownHref('mailto:team@example.com'), 'mailto:team@example.com');
  assert.equal(sanitizeMarkdownHref(' javascript:alert(1)'), null);
  assert.equal(sanitizeMarkdownHref('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeMarkdownHref('/local/path'), null);
  assert.equal(sanitizeMarkdownHref('example.com'), null);
});

test('latestUserMessageContent returns the most recent non-empty user message', () => {
  assert.equal(latestUserMessageContent([
    { speaker: 'user', content: 'first question' },
    { speaker: 'agent', content: 'answer' },
    { speaker: 'user', content: '  ' },
    { speaker: 'user', content: 'follow up' },
  ]), 'follow up');

  assert.equal(latestUserMessageContent([{ speaker: 'agent', content: 'answer' }]), '');
  assert.equal(latestUserMessageContent(null), '');
});
