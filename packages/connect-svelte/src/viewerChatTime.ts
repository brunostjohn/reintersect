import { m } from "@reintersect/copy/messages";
import { timeOfDay } from "@reintersect/ui/timeOfDay";
import { localViewerMoment, stableViewerDate } from "./viewerTime";

const STABLE_LOCALE = "en-US";

const STABLE_ZONE = "UTC";

const DAY_MS = 86_400_000;

const ISO_DAY_LENGTH = 10;

const STABLE_DAY = new Intl.DateTimeFormat(STABLE_LOCALE, {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: STABLE_ZONE,
});

const LOCAL_DAY = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "long",
  day: "numeric",
});

const LOCAL_DAY_WITH_YEAR = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

const LOCAL_SHORT_DATE = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

const localDayKey = (time: number) => new Date(time).toDateString();

export const chatDayKey = (time: string, local: boolean) =>
  local
    ? localDayKey(Date.parse(time))
    : new Date(Date.parse(time)).toISOString().slice(0, ISO_DAY_LENGTH);

export const sameChatDay = (first: string, second: string, local: boolean) =>
  chatDayKey(first, local) === chatDayKey(second, local);

export interface ChatDayLabelOptions {
  readonly at: string;
  readonly now: number | null;
}

export const chatDayLabel = ({ at, now }: ChatDayLabelOptions) => {
  const time = Date.parse(at);

  if (now === null) return STABLE_DAY.format(time);
  if (localDayKey(time) === localDayKey(now)) return m.connect_viewer_chat_day_today();
  if (localDayKey(time) === localDayKey(now - DAY_MS)) return m.connect_viewer_chat_day_yesterday();

  return new Date(time).getFullYear() === new Date(now).getFullYear()
    ? LOCAL_DAY.format(time)
    : LOCAL_DAY_WITH_YEAR.format(time);
};

export const chatTimeLabel = (time: string, local: boolean) =>
  local ? timeOfDay(new Date(time)) : stableViewerDate(time);

export const chatTimeTitle = (time: string, local: boolean) =>
  local ? localViewerMoment(time) : undefined;

export const chatActivityLabel = ({ at, now }: ChatDayLabelOptions) => {
  const time = Date.parse(at);

  if (now === null) return stableViewerDate(at);

  return localDayKey(time) === localDayKey(now)
    ? timeOfDay(new Date(time))
    : LOCAL_SHORT_DATE.format(time);
};
