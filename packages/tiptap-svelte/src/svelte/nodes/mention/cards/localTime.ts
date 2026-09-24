import { Option } from "effect";

const TIME_OF_DAY_LOCALE = "en-US";
const LOCAL_TIME_FORMATTERS = new Map<string, Intl.DateTimeFormat>();

const localTimeFormatter = (timeZone: string, locale: string) => {
  const key = `${locale}|${timeZone}`;

  return Option.orElse(Option.fromNullable(LOCAL_TIME_FORMATTERS.get(key)), () => {
    try {
      const formatter = new Intl.DateTimeFormat(locale, {
        hour: "numeric",
        minute: "2-digit",
        timeZone,
      });

      LOCAL_TIME_FORMATTERS.set(key, formatter);

      return Option.some(formatter);
    } catch {
      return Option.none();
    }
  });
};

interface FormatLocalTimeOptions {
  readonly date: Date;
  readonly timeZone: string;
  readonly locale?: string;
}

export const formatLocalTime = ({
  date,
  timeZone,
  locale = TIME_OF_DAY_LOCALE,
}: FormatLocalTimeOptions) =>
  Option.map(localTimeFormatter(timeZone, locale), (formatter) => formatter.format(date));

export const isViewerTimeZone = (timeZone: string) =>
  timeZone === new Intl.DateTimeFormat().resolvedOptions().timeZone;
