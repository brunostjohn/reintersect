import { Option, pipe, String } from "effect";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;

const pad = (value: number) => String.padStart(2, "0")(`${value}`);

const isValidDate = (date: Date) => !Number.isNaN(date.getTime());

const localDay = (match: RegExpExecArray) =>
  new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);

export const parseBlockDate = (value: string | null | undefined) =>
  pipe(
    Option.fromNullable(value),
    Option.map((text) =>
      pipe(
        Option.fromNullable(ISO_DATE.exec(text)),
        Option.match({ onNone: () => new Date(text), onSome: localDay }),
      ),
    ),
    Option.filter(isValidDate),
    Option.getOrUndefined,
  );

export const formatBlockDay = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const formatBlockDate = (date: Date, dateOnly: boolean) =>
  dateOnly ? formatBlockDay(date) : date.toISOString();

export const compareBlockDates = (left: Date, right: Date, dateOnly: boolean) =>
  dateOnly
    ? formatBlockDay(left).localeCompare(formatBlockDay(right))
    : left.getTime() - right.getTime();

export const formatBoundary = (date: Date, dateOnly: boolean) =>
  new Intl.DateTimeFormat(
    undefined,
    dateOnly ? { dateStyle: "medium" } : { dateStyle: "medium", timeStyle: "short" },
  ).format(date);
