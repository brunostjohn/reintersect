import { Option } from "effect";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";

const zonedTimeFormatter = Option.liftThrowable(
  (timeZone: string) =>
    new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
      timeZone,
      ...CLOCK_HOUR_OPTIONS,
    }),
);

interface ZonedTimeOptions {
  readonly time: number;
  readonly timeZone: string;
}

export const formatZonedTime = ({ time, timeZone }: ZonedTimeOptions) =>
  Option.map(zonedTimeFormatter(timeZone), (formatter) => formatter.format(time));

interface LocalTimeGateOptions {
  readonly memoryFacts: boolean;
  readonly isSelf: boolean;
  readonly timeZone: string | null;
  readonly viewerTimeZone: string | null;
}

export const showsLocalTime = ({
  memoryFacts,
  isSelf,
  timeZone,
  viewerTimeZone,
}: LocalTimeGateOptions) =>
  memoryFacts && !isSelf && timeZone !== null && timeZone !== viewerTimeZone;
