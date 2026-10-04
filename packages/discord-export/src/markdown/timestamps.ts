import { Option } from "effect";

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });

const pad = (value: number) => String(value).padStart(2, "0");

const shortTime = (date: Date) => `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;

const longTime = (date: Date) => `${shortTime(date)}:${pad(date.getUTCSeconds())}`;

const shortDate = (date: Date) =>
  `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}`;

const longDate = (date: Date) =>
  `${date.getUTCDate()} ${MONTH.format(date)} ${date.getUTCFullYear()}`;

const dateTime = (date: Date) => `${longDate(date)} ${shortTime(date)} UTC`;

const TIMESTAMP_FORMATS: Readonly<Record<string, (date: Date) => string>> = {
  t: (date) => `${shortTime(date)} UTC`,
  T: (date) => `${longTime(date)} UTC`,
  d: shortDate,
  D: longDate,
  f: dateTime,
  F: (date) => `${WEEKDAY.format(date)}, ${dateTime(date)}`,
};

export const formatTimestamp = (ms: number, style: string) =>
  Option.getOrElse(Option.fromNullable(TIMESTAMP_FORMATS[style]), () => dateTime)(new Date(ms));
