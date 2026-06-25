type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: string;
};

function partsInZone(date: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  });
  const parts = Object.fromEntries(
    formatter
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: parts.weekday,
  };
}

function zoneOffsetMs(date: Date, timeZone: string): number {
  const parts = partsInZone(date, timeZone);
  const representedAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return representedAsUtc - date.getTime();
}

/** Converts a local wall-clock time in an IANA zone to its UTC instant. */
function localTimeToUtc(
  timeZone: string,
  values: { year: number; month: number; day: number; hour?: number; minute?: number; second?: number },
): Date {
  const guess = new Date(
    Date.UTC(
      values.year,
      values.month - 1,
      values.day,
      values.hour ?? 0,
      values.minute ?? 0,
      values.second ?? 0,
    ),
  );
  let instant = new Date(guess.getTime() - zoneOffsetMs(guess, timeZone));
  // Recalculate once to handle DST transitions around the guessed instant.
  instant = new Date(guess.getTime() - zoneOffsetMs(instant, timeZone));
  return instant;
}

export function startOfDayInTimeZone(timeZone: string, now = new Date()): string {
  const parts = partsInZone(now, timeZone);
  return localTimeToUtc(timeZone, {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: 0,
    minute: 0,
    second: 0,
  }).toISOString();
}


export function nextDayStartInTimeZone(timeZone: string, now = new Date()): string {
  const parts = partsInZone(now, timeZone);
  const next = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
  return localTimeToUtc(timeZone, {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  }).toISOString();
}

export function startOfWeekInTimeZone(timeZone: string, now = new Date()): string {
  const parts = partsInZone(now, timeZone);
  const weekdayIndex: Record<string, number> = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
  };
  const localMonday = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day - (weekdayIndex[parts.weekday] ?? 0)),
  );
  return localTimeToUtc(timeZone, {
    year: localMonday.getUTCFullYear(),
    month: localMonday.getUTCMonth() + 1,
    day: localMonday.getUTCDate(),
  }).toISOString();
}

/** Backward-compatible UTC week helper used by tests and callers without a profile. */
export function startOfWeekIso(now = new Date()): string {
  return startOfWeekInTimeZone("UTC", now);
}

/** Human-friendly relative due label without guilt language. */
export function dueLabel(
  dueAt: string | null,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  now = new Date(),
): string | null {
  if (!dueAt) return null;
  const dueParts = partsInZone(new Date(dueAt), timeZone);
  const nowParts = partsInZone(now, timeZone);
  const dueDay = Date.UTC(dueParts.year, dueParts.month - 1, dueParts.day);
  const currentDay = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day);
  const difference = Math.round((dueDay - currentDay) / 86_400_000);
  if (difference === 0) return "Today";
  if (difference === 1) return "Tomorrow";
  if (difference === -1) return "Yesterday";
  if (difference > 1 && difference <= 7) return `In ${difference} days`;
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    month: "short",
    day: "numeric",
  }).format(new Date(dueAt));
}
