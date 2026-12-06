const MANILA_TIMEZONE = "Asia/Manila";
const YMD_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

const manilaYmdFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: MANILA_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const manilaDateDisplayFormatter = new Intl.DateTimeFormat("en-PH", {
  timeZone: MANILA_TIMEZONE,
  month: "short",
  day: "numeric",
  year: "numeric",
});

const manilaDateTimeDisplayFormatter = new Intl.DateTimeFormat("en-PH", {
  timeZone: MANILA_TIMEZONE,
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const manilaHourDowFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: MANILA_TIMEZONE,
  weekday: "short",
  hour: "2-digit",
  hour12: false,
});

const manilaTimePartsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: MANILA_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const WEEKDAY_TO_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/**
 * Validates that a string is formatted as YYYY-MM-DD and represents a real
 * Gregorian calendar date (rejecting rollovers such as "2026-02-31").
 */
export function isValidYmd(ymd: string): boolean {
  if (!YMD_PATTERN.test(ymd)) {
    return false;
  }
  const [y, m, d] = ymd.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return (
    !Number.isNaN(utc.getTime()) &&
    utc.getUTCFullYear() === y &&
    utc.getUTCMonth() === m - 1 &&
    utc.getUTCDate() === d
  );
}

function parseYmdParts(ymd: string): [number, number, number] {
  if (!isValidYmd(ymd)) {
    throw new Error(`Invalid YYYY-MM-DD date string: "${ymd}"`);
  }
  const [y, m, d] = ymd.split("-").map(Number);
  return [y, m, d];
}

function toValidDate(input: Date | string): Date {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      throw new Error("Invalid Date instance");
    }
    return input;
  }

  let parsed: Date;
  if (YMD_PATTERN.test(input)) {
    parseYmdParts(input);
    parsed = new Date(`${input}T00:00:00.000+08:00`);
  } else {
    parsed = new Date(input);
  }

  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid date string: "${input}"`);
  }
  return parsed;
}

/**
 * Returns the current calendar date in Asia/Manila (UTC+8) as YYYY-MM-DD.
 */
export function getManilaToday(now: Date = new Date()): string {
  return manilaYmdFormatter.format(now);
}

/**
 * Returns the current calendar date in Asia/Manila (UTC+8) as YYYYMMDD.
 */
export function getManilaCompactDate(now: Date = new Date()): string {
  return getManilaToday(now).replace(/-/g, "");
}

/**
 * Returns a Manila timestamp string formatted as YYYYMMDD-HHmmss for export filenames.
 */
export function getManilaCompactTimestamp(now: Date = new Date()): string {
  const datePart = getManilaCompactDate(now);
  const parts = manilaTimePartsFormatter.formatToParts(now);
  const hh = parts.find((p) => p.type === "hour")?.value ?? "00";
  const mm = parts.find((p) => p.type === "minute")?.value ?? "00";
  const ss = parts.find((p) => p.type === "second")?.value ?? "00";
  return `${datePart}-${hh === "24" ? "00" : hh}${mm}${ss}`;
}

/**
 * Adds a signed integer number of calendar days to a YYYY-MM-DD date string.
 */
export function addDaysToYmd(ymd: string, days: number): string {
  const [y, m, d] = parseYmdParts(ymd);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Returns (laterYmd - earlierYmd) in whole calendar days.
 */
export function diffDaysYmd(laterYmd: string, earlierYmd: string): number {
  const [y2, m2, d2] = parseYmdParts(laterYmd);
  const [y1, m1, d1] = parseYmdParts(earlierYmd);
  return Math.round(
    (Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / MS_PER_DAY
  );
}

/**
 * Returns UTC [start, endExclusive) bounds corresponding to a full PHT calendar day.
 */
export function getManilaDayRangeUTC(ymd: string): {
  start: Date;
  endExclusive: Date;
} {
  parseYmdParts(ymd);
  const start = new Date(`${ymd}T00:00:00.000+08:00`);
  const endExclusive = new Date(`${addDaysToYmd(ymd, 1)}T00:00:00.000+08:00`);
  return { start, endExclusive };
}

/**
 * Extracts dayOfWeek (0 = Sun .. 6 = Sat) and hour (0..23) in Asia/Manila.
 */
export function getManilaHourAndDow(utcDate: Date | string): {
  dayOfWeek: number;
  hour: number;
} {
  const date = toValidDate(utcDate);
  const parts = manilaHourDowFormatter.formatToParts(date);
  const weekdayStr = parts.find((p) => p.type === "weekday")?.value ?? "Sun";
  const hourStr = parts.find((p) => p.type === "hour")?.value ?? "0";
  const parsedHour = Number.parseInt(hourStr, 10);

  return {
    dayOfWeek: WEEKDAY_TO_INDEX[weekdayStr] ?? 0,
    hour: parsedHour === 24 || Number.isNaN(parsedHour) ? 0 : parsedHour,
  };
}

/**
 * Formats a Date, ISO timestamp, or YYYY-MM-DD calendar date in Asia/Manila (e.g. "Dec 7, 2026").
 */
export function formatManilaDate(input: Date | string): string {
  return manilaDateDisplayFormatter.format(toValidDate(input));
}

/**
 * Formats a Date or ISO timestamp with date & time in Asia/Manila (e.g. "Dec 7, 2026, 3:34 PM").
 */
export function formatManilaDateTime(input: Date | string): string {
  return manilaDateTimeDisplayFormatter.format(toValidDate(input));
}

/**
 * Formats a numeric string or number as Philippine Pesos (e.g. "₱500.00").
 */
export function formatPhp(value: string | number): string {
  const num = typeof value === "number" ? value : Number(value);
  const safe = Number.isFinite(num) ? num : 0;
  return `₱${safe.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
