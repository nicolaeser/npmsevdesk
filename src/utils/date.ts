import { SevdeskConfigurationError } from "./errors.js";
import { validateDate, validateSevdeskDateString, validateUnixTimestamp } from "./validation.js";

const MAX_UNIX_SECONDS = 9_999_999_999;
const berlinHour = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  hour: "2-digit",
  hourCycle: "h23"
});

const berlinDay = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "numeric",
  day: "numeric"
});

export type SevdeskTimestamp = number | Date;

export type SevdeskDateInput = string | SevdeskTimestamp;

export function toUnixTimestamp(value: SevdeskTimestamp): number {
  return validateUnixTimestamp(value, "sevdesk timestamp");
}

export function toRangeTimestamp(
  value: SevdeskDateInput,
  edge: "start" | "end",
  label: string
): number {
  const seconds = validateUnixTimestamp(
    typeof value === "string" ? parseRangeDate(value, edge, label) : value,
    label
  );
  if (seconds > MAX_UNIX_SECONDS) {
    throw new SevdeskConfigurationError(`${label} must be in Unix seconds, not milliseconds.`);
  }
  return seconds;
}

function parseRangeDate(value: string, edge: "start" | "end", label: string): SevdeskTimestamp {
  if (/^\d{9,10}$/.test(value)) return Number(value);
  const date = validateSevdeskDateString(value, label);
  if (date.includes("T")) return new Date(date);
  const [year, month, day] = (
    date.includes(".") ? date.split(".").reverse() : date.split("-")
  ).map(Number) as [number, number, number];
  return edge === "start"
    ? berlinMidnight(year, month, day)
    : berlinMidnight(year, month, day + 1) - 1;
}

function berlinMidnight(year: number, month: number, day: number): number {
  const utc = new Date(0).setUTCFullYear(year, month - 1, day) / 1_000;
  const summer = utc - 7_200;
  return berlinHour.format(summer * 1_000) === "00" ? summer : utc - 3_600;
}

export function formatSevdeskDate(value: SevdeskTimestamp = new Date()): string {
  const date =
    value instanceof Date
      ? validateDate(value, "sevdesk date")
      : new Date(validateUnixTimestamp(value, "sevdesk date") * 1_000);
  const { year, month, day } = germanCalendarDay(date);
  return `${String(day).padStart(2, "0")}.${String(month).padStart(2, "0")}.${year}`;
}

export function germanCalendarDay(date: Date): {
  readonly year: number;
  readonly month: number;
  readonly day: number;
} {
  const parts = berlinDay.formatToParts(date);
  const part = (type: "year" | "month" | "day") =>
    Number(parts.find((candidate) => candidate.type === type)?.value);
  return { year: part("year"), month: part("month"), day: part("day") };
}
