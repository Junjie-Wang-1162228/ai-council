# Council Grid Dispatch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a local V2 meeting view with four role columns and one-click multi-role dispatch while preserving role isolation.

**Architecture:** Reuse the existing `/api/ask-stream` single-role endpoint and issue independent browser requests for each selected role. The frontend owns multi-dispatch orchestration; the backend remains unchanged so each role still receives only its own persona, own memory/history, shared facts, and the user message.

**Tech Stack:** Next.js App Router, React state in `app/workbench.js`, plain CSS in `app/globals.css`, Node test runner for small pure UI helpers.

---

### Task 1: Add Multi-Role Selection Helpers

**Files:**
- Create: `lib/council-ui.mjs`
- Test: `tests/council-ui.test.mjs`

- [ ] **Step 1: Write the failing test**

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeDispatchRoles,
  nextRoleSelection,
  roleReadsSharedFacts,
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/council-ui.test.mjs`

Expected: FAIL with module not found for `../lib/council-ui.mjs`.

- [ ] **Step 3: Write minimal implementation**

Create `lib/council-ui.mjs` with:

```js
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/council-ui.test.mjs`

Expected: PASS.

### Task 2: Add Meeting View and Multi-Dispatch

**Files:**
- Modify: `app/workbench.js`
- Modify: `app/globals.css`
- Test: `tests/council-ui.test.mjs`

- [ ] **Step 1: Import helpers and add state**

In `app/workbench.js`, import `normalizeDispatchRoles`, `nextRoleSelection`, and `roleReadsSharedFacts`. Add state for `viewMode`, `dispatchRoles`, and `submittingRoles`.

- [ ] **Step 2: Replace single-role submit with reusable role request helper**

Extract the existing stream-reading logic into `sendMessageToRole(targetRole, trimmedMessage, targetTopicId)`. It should append the user message and a pending agent message only for `targetRole`, call `/api/ask-stream`, stream deltas into that role's history, attach token counts on `done`, and preserve the existing error behavior.

- [ ] **Step 3: Add one-click dispatch**

Update `handleSubmit` so when `viewMode === 'council'`, it sends the same message to every normalized selected role with `Promise.allSettled`. Each request must call `/api/ask-stream` independently and pass `withShared: roleReadsSharedFacts(targetRole, withShared)`.

- [ ] **Step 4: Render the meeting view**

Add a segmented control for `单聊` and `会议`. In meeting view, render four role columns with each role's history, status, and token metadata. Keep the existing secretary panel unchanged.

- [ ] **Step 5: Style the meeting grid**

In `app/globals.css`, add compact styles for the view switch, role selection checkboxes, and responsive four-column grid. The grid should scroll internally and remain usable on desktop and mobile.

- [ ] **Step 6: Run verification**

Run:

```bash
npm test
PATH=/opt/homebrew/bin:$PATH npm run dev
```

Then open `http://localhost:3000`, log in locally, switch to `会议`, select multiple roles, and send a short message. Expected: each selected role gets its own pending state and response; unselected roles do not get new messages.
