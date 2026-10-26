import { m } from "@reintersect/copy/messages";
import { activityTimeBucket } from "@reintersect/effect/schema";
import { Match } from "effect";

const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "short" });

const DATE = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

const FULL = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const FACT = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export const activityRowTime = (at: number, now: number) =>
  Match.value(activityTimeBucket(at, now)).pipe(
    Match.when("today", () => TIME.format(at)),
    Match.when("yesterday", () => m.activity_time_yesterday()),
    Match.when("thisWeek", () => WEEKDAY.format(at)),
    Match.when("earlier", () => DATE.format(at)),
    Match.exhaustive,
  );

export const activityFullTime = (at: number) => FULL.format(at);

export const activityFactTime = (at: number) => FACT.format(at);
