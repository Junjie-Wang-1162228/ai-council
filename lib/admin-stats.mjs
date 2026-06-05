import { prisma } from './prisma.mjs';

const dayMs = 24 * 60 * 60 * 1000;

function normalizeOffset(value) {
  const offset = Number(value);

  return Number.isFinite(offset) ? offset : 0;
}

function localDateKey(date, timezoneOffsetMinutes) {
  const localDate = new Date(date.getTime() - timezoneOffsetMinutes * 60 * 1000);
  const year = localDate.getUTCFullYear();
  const month = String(localDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(localDate.getUTCDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function startOfLocalDayUtc(date, timezoneOffsetMinutes) {
  const key = localDateKey(date, timezoneOffsetMinutes);
  const [year, month, day] = key.split('-').map(Number);

  return new Date(Date.UTC(year, month - 1, day) + timezoneOffsetMinutes * 60 * 1000);
}

function emptyRows(rangeStart, timezoneOffsetMinutes) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(rangeStart.getTime() + index * dayMs);

    return {
      date: localDateKey(date, timezoneOffsetMinutes),
      newUsers: 0,
      tokensIn: 0,
      tokensOut: 0,
      totalTokens: 0,
    };
  });
}

function addUserToRows(rowsByDate, createdAt, timezoneOffsetMinutes) {
  const row = rowsByDate.get(localDateKey(createdAt, timezoneOffsetMinutes));

  if (row) {
    row.newUsers += 1;
  }
}

function addUsageToRows(rowsByDate, usageLog, timezoneOffsetMinutes) {
  const row = rowsByDate.get(localDateKey(usageLog.createdAt, timezoneOffsetMinutes));

  if (!row) {
    return;
  }

  row.tokensIn += Number(usageLog.tokensIn) || 0;
  row.tokensOut += Number(usageLog.tokensOut) || 0;
  row.totalTokens = row.tokensIn + row.tokensOut;
}

export async function getAdminStats(
  {
    now = new Date(),
    timezoneOffsetMinutes = 0,
  } = {},
  {
    db = prisma,
  } = {},
) {
  const offset = normalizeOffset(timezoneOffsetMinutes);
  const todayStart = startOfLocalDayUtc(now, offset);
  const tomorrowStart = new Date(todayStart.getTime() + dayMs);
  const rangeStart = new Date(todayStart.getTime() - 6 * dayMs);
  const rows = emptyRows(rangeStart, offset);
  const rowsByDate = new Map(rows.map((row) => [row.date, row]));

  const [totalUsers, recentUsers, recentUsageLogs] = await Promise.all([
    db.user.count(),
    db.user.findMany({
      where: {
        createdAt: {
          gte: rangeStart,
          lt: tomorrowStart,
        },
      },
      select: {
        createdAt: true,
      },
    }),
    db.usageLog.findMany({
      where: {
        createdAt: {
          gte: rangeStart,
          lt: tomorrowStart,
        },
      },
      select: {
        tokensIn: true,
        tokensOut: true,
        createdAt: true,
      },
    }),
  ]);

  for (const user of recentUsers) {
    addUserToRows(rowsByDate, user.createdAt, offset);
  }

  for (const usageLog of recentUsageLogs) {
    addUsageToRows(rowsByDate, usageLog, offset);
  }

  const todayKey = localDateKey(todayStart, offset);
  const todayRow = rowsByDate.get(todayKey) || {
    newUsers: 0,
    totalTokens: 0,
  };

  return {
    generatedAt: now.toISOString(),
    timezoneOffsetMinutes: offset,
    summary: {
      newUsersToday: todayRow.newUsers,
      totalUsers,
      tokensToday: todayRow.totalTokens,
      tokensLast7Days: rows.reduce((total, row) => total + row.totalTokens, 0),
    },
    userRows: rows.map(({ date, newUsers }) => ({
      date,
      newUsers,
    })),
    tokenRows: rows.map(({ date, tokensIn, tokensOut, totalTokens }) => ({
      date,
      tokensIn,
      tokensOut,
      totalTokens,
    })),
  };
}
