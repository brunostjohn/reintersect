import { m } from "@reintersect/copy/messages";

const CRUMB_DAY = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
});

export const recapCrumb = (startedAt: number | null) =>
  startedAt === null
    ? m.calls_recap_call_title_fallback()
    : m.calls_recap_breadcrumb_call({ date: CRUMB_DAY.format(startedAt) });
