import { Array, Option, pipe, String } from "effect";
import { escapeMrkdwn, mrkdwnLink } from "./mrkdwn.ts";

const BYTES_PER_KILOBYTE = 1024;
const SIZE_UNITS: Array.NonEmptyReadonlyArray<string> = ["KB", "MB", "GB"];
const ONE_DECIMAL_BELOW = 10;
const MS_PER_SECOND = 1000;
const FILE_EXTENSION = /\.([a-z0-9]{1,8})$/iu;

const SHORT_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const LONG_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export const boldLink = (url: string, label: string) => `*${mrkdwnLink(url, label)}*`;

export const boldText = (text: string) => `*${escapeMrkdwn(text)}*`;

export interface SlackDateOptions {
  readonly seconds: number;
  readonly withYear: boolean;
}

export const slackDate = ({ seconds, withYear }: SlackDateOptions) => {
  const fallback = (withYear ? LONG_DATE : SHORT_DATE).format(new Date(seconds * MS_PER_SECOND));

  return `<!date^${Math.floor(seconds)}^{date_short}|${escapeMrkdwn(fallback)}>`;
};

const sizeText = (value: number, unit: string) =>
  `${value < ONE_DECIMAL_BELOW ? value.toFixed(1) : Math.round(value)} ${unit}`;

const scaledSize = (
  value: number,
  [unit, ...larger]: Array.NonEmptyReadonlyArray<string>,
): string =>
  Array.match(larger, {
    onEmpty: () => sizeText(value, unit),
    onNonEmpty: (next) =>
      value < BYTES_PER_KILOBYTE
        ? sizeText(value, unit)
        : scaledSize(value / BYTES_PER_KILOBYTE, next),
  });

export const fileSizeLabel = (bytes: number) =>
  bytes < BYTES_PER_KILOBYTE ? `${bytes} B` : scaledSize(bytes / BYTES_PER_KILOBYTE, SIZE_UNITS);

export const fileTypeLabel = (name: string, mimeType: string) =>
  pipe(
    Option.fromNullable(FILE_EXTENSION.exec(name)?.[1]),
    Option.orElse(() =>
      Option.liftPredicate(String.split(mimeType, "/")[1] ?? "", String.isNonEmpty),
    ),
    Option.map(String.toUpperCase),
    Option.getOrElse(() => "File"),
  );

export const joinDot = (parts: ReadonlyArray<string>) =>
  Array.join(Array.filter(parts, String.isNonEmpty), " · ");
