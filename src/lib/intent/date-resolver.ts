import { getSeedReferenceDate } from "@/lib/seed/synthetic-data";

export type RelativeRangeToken =
  | "last_7_days"
  | "today"
  | "this_month"
  | "last_month"
  | "next_7_days";

export interface ResolvedDateInterval {
  token: RelativeRangeToken;
  timezone: string;
  fromIso: string;
  toIso: string;
  windowDays: number;
  label: string;
}

export function getBusinessTimezone(): string {
  return process.env.BUSINESS_TIMEZONE?.trim() || "Asia/Kolkata";
}

/**
 * Extracts calendar year, month (1-12), and day (1-31) in the target IANA timezone.
 */
function getZonedDateParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  return { year, month, day };
}

/**
 * Computes the UTC instant corresponding to local midnight (00:00:00.000)
 * of (year, month, day) in the given IANA timezone.
 */
function zonedMidnightUtc(
  year: number,
  month: number,
  day: number,
  timeZone: string
): Date {
  // Start with UTC midnight estimate, then adjust by the timezone's offset at that instant
  const utcGuess = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  const offsetMs = getTimezoneOffsetMs(new Date(utcGuess), timeZone);
  const adjusted = new Date(utcGuess - offsetMs);
  // Re-check offset in case of DST boundary transitions
  const offsetCheck = getTimezoneOffsetMs(adjusted, timeZone);
  if (offsetCheck !== offsetMs) {
    return new Date(utcGuess - offsetCheck);
  }
  return adjusted;
}

function getTimezoneOffsetMs(date: Date, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = dtf.formatToParts(date);
  const y = Number(parts.find((p) => p.type === "year")?.value);
  const m = Number(parts.find((p) => p.type === "month")?.value);
  const d = Number(parts.find((p) => p.type === "day")?.value);
  let h = Number(parts.find((p) => p.type === "hour")?.value);
  if (h === 24) h = 0;
  const min = Number(parts.find((p) => p.type === "minute")?.value);
  const sec = Number(parts.find((p) => p.type === "second")?.value);
  const asUtc = Date.UTC(y, m - 1, d, h, min, sec, 0);
  const rawUtc = Math.floor(date.getTime() / 1000) * 1000;
  return asUtc - rawUtc;
}

function addCalendarDays(
  year: number,
  month: number,
  day: number,
  deltaDays: number
) {
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  };
}

export function resolveRelativeDateInterval(
  token: RelativeRangeToken,
  options?: { referenceDate?: Date; timeZone?: string }
): ResolvedDateInterval {
  const timeZone = options?.timeZone || getBusinessTimezone();
  const ref = options?.referenceDate ?? getSeedReferenceDate();
  const { year, month, day } = getZonedDateParts(ref, timeZone);

  const todayStart = zonedMidnightUtc(year, month, day, timeZone);
  const tomorrow = addCalendarDays(year, month, day, 1);
  const todayEnd = new Date(
    zonedMidnightUtc(tomorrow.year, tomorrow.month, tomorrow.day, timeZone).getTime() - 1
  );

  if (token === "today") {
    return {
      token,
      timezone: timeZone,
      fromIso: todayStart.toISOString(),
      toIso: todayEnd.toISOString(),
      windowDays: 1,
      label: `Today (${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")} ${timeZone})`,
    };
  }

  if (token === "last_7_days") {
    const startCal = addCalendarDays(year, month, day, -6);
    const fromDate = zonedMidnightUtc(
      startCal.year,
      startCal.month,
      startCal.day,
      timeZone
    );
    return {
      token,
      timezone: timeZone,
      fromIso: fromDate.toISOString(),
      toIso: todayEnd.toISOString(),
      windowDays: 7,
      label: "Last 7 days",
    };
  }

  if (token === "next_7_days") {
    const endCal = addCalendarDays(year, month, day, 7);
    const toDate = new Date(
      zonedMidnightUtc(endCal.year, endCal.month, endCal.day, timeZone).getTime() - 1
    );
    return {
      token,
      timezone: timeZone,
      fromIso: todayStart.toISOString(),
      toIso: toDate.toISOString(),
      windowDays: 7,
      label: "Next 7 days",
    };
  }

  if (token === "this_month") {
    const monthStart = zonedMidnightUtc(year, month, 1, timeZone);
    const diffDays = Math.max(
      1,
      Math.round((todayEnd.getTime() - monthStart.getTime()) / 86400000)
    );
    return {
      token,
      timezone: timeZone,
      fromIso: monthStart.toISOString(),
      toIso: todayEnd.toISOString(),
      windowDays: diffDays,
      label: `This month (${year}-${String(month).padStart(2, "0")})`,
    };
  }

  // last_month (handles January -> previous year December transition cleanly)
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevMonthStart = zonedMidnightUtc(prevYear, prevMonth, 1, timeZone);
  const currMonthStart = zonedMidnightUtc(year, month, 1, timeZone);
  const prevMonthEnd = new Date(currMonthStart.getTime() - 1);
  const daysInPrevMonth = Math.round(
    (currMonthStart.getTime() - prevMonthStart.getTime()) / 86400000
  );

  return {
    token: "last_month",
    timezone: timeZone,
    fromIso: prevMonthStart.toISOString(),
    toIso: prevMonthEnd.toISOString(),
    windowDays: daysInPrevMonth,
    label: `Last month (${prevYear}-${String(prevMonth).padStart(2, "0")})`,
  };
}

export function inferRelativeRangeFromText(
  text: string
): RelativeRangeToken | null {
  const lower = text.toLowerCase();
  if (
    /(next|within|coming)\s+(seven|7)\s+days/.test(lower) ||
    /(agle|aane\s+wale)\s+(saat|7)\s+din/.test(lower) ||
    /अगले\s+(?:सात|7)\s+दिन|पुढील\s+(?:सात|7)\s+दिवस/.test(text)
  ) {
    return "next_7_days";
  }
  if (
    /(last|past|trailing)\s+(seven|7)\s+days/.test(lower) ||
    /(pichle|pichhle|beete)\s+(saat|7)\s+din/.test(lower) ||
    /पिछले\s+(?:सात|7)\s+दिन(?:ों)?|मागील\s+(?:सात|7)\s+दिवस(?:ांतील|ांत)?/.test(text)
  ) {
    return "last_7_days";
  }
  if (
    /\blast\s+month\b/.test(lower) ||
    /\bpichle\s+mahine\b/.test(lower) ||
    /पिछला\s+महीना|पिछले\s+महीने|मागील\s+महिना|मागील\s+महिन्या/.test(text)
  ) {
    return "last_month";
  }
  if (
    /\bthis\s+month\b/.test(lower) ||
    /\bis\s+mahine\b/.test(lower) ||
    /इस\s+महीने|या\s+महिन्यात/.test(text)
  ) {
    return "this_month";
  }
  if (
    /\btoday\b/.test(lower) ||
    /\baaj\b/.test(lower) ||
    /आज(?:चे|चा)?/.test(text)
  ) {
    return "today";
  }
  return null;
}
