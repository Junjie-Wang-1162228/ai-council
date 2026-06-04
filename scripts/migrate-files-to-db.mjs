import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseTranscriptMarkdown } from '../lib/council-engine.mjs';
import { disconnectPrisma, prisma } from '../lib/prisma.mjs';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(moduleDir, '..');
const topicsRoot = path.join(projectRoot, 'council', 'topics');
const roles = [
  'contrarian',
  'first-principles',
  'expansionist',
  'outsider',
];

function argValue(name) {
  const equalsPrefix = `${name}=`;
  const equalsArg = process.argv.slice(2).find((arg) => arg.startsWith(equalsPrefix));

  if (equalsArg) {
    return equalsArg.slice(equalsPrefix.length).trim();
  }

  const index = process.argv.indexOf(name);

  if (index !== -1) {
    return process.argv[index + 1]?.trim() || '';
  }

  return '';
}

function usage() {
  return [
    'Usage:',
    '  node scripts/migrate-files-to-db.mjs --email user@example.com',
    '',
    'Notes:',
    '- The user must already exist in the database.',
    '- Existing DB topics with the same title for that user are skipped.',
    '- Secretary session files are imported into Summary, not SharedMemory.',
  ].join('\n');
}

async function readOptionalText(filePath) {
  try {
    return await readFile(filePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return '';
    }

    throw error;
  }
}

async function readOptionalJson(filePath) {
  const raw = await readOptionalText(filePath);

  if (!raw.trim()) {
    return null;
  }

  return JSON.parse(raw);
}

async function listDirectoryEntries(dirPath) {
  try {
    return await readdir(dirPath, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return [];
    }

    throw error;
  }
}

async function listRegularFiles(dirPath) {
  const entries = await listDirectoryEntries(dirPath);
  const files = [];

  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const entryPath = path.join(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...(await listRegularFiles(entryPath)));
    } else if (entry.isFile()) {
      files.push(entryPath);
    }
  }

  return files;
}

async function readDirectoryAsMemory(dirPath) {
  const files = await listRegularFiles(dirPath);
  const sections = [];

  for (const filePath of files) {
    const relativePath = path.relative(projectRoot, filePath);
    const content = await readFile(filePath, 'utf8');
    sections.push(`### ${relativePath}\n\n${content.trim() || '(empty)'}`);
  }

  return sections.join('\n\n');
}

function validDateOrFallback(value, fallback) {
  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function summaryDateFromFilename(filename, fallback) {
  const match = filename.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/,
  );

  if (!match) {
    return fallback;
  }

  const [, year, month, day, hour, minute, second, millisecond] = match;

  return validDateOrFallback(
    `${year}-${month}-${day}T${hour}:${minute}:${second}.${millisecond}Z`,
    fallback,
  );
}

async function topicDirs() {
  const entries = await listDirectoryEntries(topicsRoot);

  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

async function importTranscriptMessages(topicRoot, topicId, topicCreatedAt) {
  const messages = [];

  for (const role of roles) {
    const transcriptPath = path.join(topicRoot, 'transcripts', `${role}.md`);
    const transcript = await readOptionalText(transcriptPath);

    if (!transcript.trim()) {
      continue;
    }

    for (const message of parseTranscriptMarkdown(transcript, role)) {
      messages.push({
        topicId,
        role,
        speaker: message.speaker,
        content: message.content,
        tokensIn: 0,
        tokensOut: 0,
        createdAt: validDateOrFallback(message.timestamp, topicCreatedAt),
      });
    }
  }

  if (messages.length > 0) {
    await prisma.message.createMany({ data: messages });
  }

  return messages.length;
}

async function importPrivateMemory(topicRoot, topicId) {
  let count = 0;

  for (const role of roles) {
    const content = await readDirectoryAsMemory(path.join(topicRoot, 'memory', role));

    if (!content.trim()) {
      continue;
    }

    await prisma.privateMemory.create({
      data: {
        topicId,
        role,
        content,
      },
    });
    count += 1;
  }

  return count;
}

async function importSummaries(topicRoot, topicId, topicCreatedAt) {
  const sessionDir = path.join(topicRoot, 'sessions');
  const entries = await listDirectoryEntries(sessionDir);
  let count = 0;

  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) {
      continue;
    }

    const filePath = path.join(sessionDir, entry.name);
    const content = await readFile(filePath, 'utf8');

    if (!content.trim()) {
      continue;
    }

    await prisma.summary.create({
      data: {
        topicId,
        content,
        createdAt: summaryDateFromFilename(entry.name, topicCreatedAt),
      },
    });
    count += 1;
  }

  return count;
}

async function importTopic(userId, topicDir) {
  const topicRoot = path.join(topicsRoot, topicDir);
  const meta = await readOptionalJson(path.join(topicRoot, 'meta.json'));
  const title = typeof meta?.title === 'string' && meta.title.trim()
    ? meta.title.trim()
    : topicDir;
  const existing = await prisma.topic.findFirst({
    where: {
      userId,
      title,
    },
    select: {
      id: true,
    },
  });

  if (existing) {
    return {
      title,
      skipped: true,
      messages: 0,
      privateMemories: 0,
      summaries: 0,
    };
  }

  const topicCreatedAt = validDateOrFallback(meta?.createdAt, new Date());
  const topic = await prisma.topic.create({
    data: {
      userId,
      title,
      createdAt: topicCreatedAt,
    },
    select: {
      id: true,
    },
  });
  const sharedContent = await readDirectoryAsMemory(path.join(topicRoot, 'memory', 'shared'));

  await prisma.sharedMemory.create({
    data: {
      topicId: topic.id,
      content: sharedContent,
    },
  });

  const privateMemories = await importPrivateMemory(topicRoot, topic.id);
  const messages = await importTranscriptMessages(topicRoot, topic.id, topicCreatedAt);
  const summaries = await importSummaries(topicRoot, topic.id, topicCreatedAt);

  return {
    title,
    skipped: false,
    messages,
    privateMemories,
    summaries,
  };
}

async function main() {
  const email = argValue('--email').toLowerCase();

  if (!email) {
    console.error(usage());
    process.exitCode = 1;
    return;
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
    },
  });

  if (!user) {
    console.error(`User not found: ${email}`);
    process.exitCode = 1;
    return;
  }

  const dirs = await topicDirs();
  const results = [];

  for (const topicDir of dirs) {
    results.push(await importTopic(user.id, topicDir));
  }

  const imported = results.filter((result) => !result.skipped);
  const skipped = results.filter((result) => result.skipped);

  console.log(`Target user: ${user.email}`);
  console.log(`Imported topics: ${imported.length}`);
  console.log(`Skipped existing-title topics: ${skipped.length}`);

  for (const result of results) {
    const prefix = result.skipped ? 'SKIP' : 'OK';
    console.log(
      `${prefix} ${result.title} messages=${result.messages} private=${result.privateMemories} summaries=${result.summaries}`,
    );
  }
}

try {
  await main();
} catch (error) {
  console.error(error?.message || 'Migration failed.');
  process.exitCode = 1;
} finally {
  await disconnectPrisma();
}
