import type { CallNoun } from "$lib/components/calls/callNoun.svelte";
import { m } from "@reintersect/copy/messages";

const CRUMB_DAY = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
});

export const recapCrumb = (startedAt: number | null, noun: CallNoun) =>
  startedAt === null
    ? m.calls_recap_call_title_fallback({ noun })
    : m.calls_recap_breadcrumb_call({ date: CRUMB_DAY.format(startedAt), noun });
