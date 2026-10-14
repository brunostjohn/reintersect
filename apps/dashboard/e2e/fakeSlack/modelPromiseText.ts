import {
  normalizedText,
  PROMISE_NOT_RELEASE,
  PROMISE_RELEASE,
} from "@reintersect/chat-structuring/acts";
import { PROMISE_TEXT_MAX_LENGTH } from "@reintersect/chat-structuring/contract";
import { Array, Option, pipe, Schema, String } from "effect";
import { allCaptures, captures, plainText } from "./modelText";

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

const TOMORROW = "tomorrow";

const DAY_WORD = /\b(?<day>sunday|monday|tuesday|wednesday|thursday|friday|saturday|tomorrow)\b/gi;

const HALF_DAY_TIME = /\b(?<hours>1[0-2]|0?[1-9])\s*(?<half>am|pm)\b/i;

const CLOCK_TIME = /\b(?<hours>[01]?\d|2[0-3]):(?<minutes>[0-5]\d)\b/;

const COMMITMENT_OPENER =
  /^(?:(?:ok|okay|sure|yes|yep|yeah)[,.!]?\s+)?(?:i'll|i’ll|i will|i'm going to|i’m going to|i can take|let me|lemme)\s+/i;

const TAKE_BACK =
  /\b(?:scratch that|forget it|forget that|never mind|nevermind|can't|cant|cannot|won't|wont|not going to|have to pass|back out)\b/;

const DAY_MS = 24 * 60 * 60 * 1000;

const NOON_HOURS = 12;

const FALLBACK_PROMISE_TEXT = "Follow up";

const DayWord = Schema.Struct({ day: Schema.Lowercase });

const HalfDayTime = Schema.Struct({ hours: Schema.NumberFromString, half: Schema.Lowercase });

const ClockTime = Schema.Struct({
  hours: Schema.NumberFromString,
  minutes: Schema.NumberFromString,
});

export interface FakeDue {
  readonly date: string;
  readonly time: string | null;
}

const padded = (value: number) => `${value}`.padStart(2, "0");

const daysAhead = (day: string, from: Date) =>
  day === TOMORROW
    ? Option.some(1)
    : Option.map(
        Array.findFirstIndex(WEEKDAYS, (name) => name === day),
        (weekday) => (weekday - from.getUTCDay() + WEEKDAYS.length) % WEEKDAYS.length || 7,
      );

const timeIn = (text: string) =>
  pipe(
    captures(HALF_DAY_TIME, HalfDayTime)(text),
    Option.map(({ hours, half }) => ({
      hours: (hours % NOON_HOURS) + (half === "pm" ? NOON_HOURS : 0),
      minutes: 0,
    })),
    Option.orElse(() => captures(CLOCK_TIME, ClockTime)(text)),
    Option.map(({ hours, minutes }) => `${padded(hours)}:${padded(minutes)}`),
    Option.getOrNull,
  );

export const dueIn = (text: string, saidOn: string): Option.Option<FakeDue> => {
  const from = new Date(`${saidOn}T00:00:00.000Z`);

  return pipe(
    Array.last(allCaptures(DAY_WORD, DayWord)(text)),
    Option.flatMap(({ day }) => daysAhead(day, from)),
    Option.map((ahead) => ({
      date: new Date(from.getTime() + ahead * DAY_MS).toISOString().slice(0, 10),
      time: timeIn(text),
    })),
  );
};

export const promisedText = (text: string) => {
  const promised = plainText(text.trim().replace(COMMITMENT_OPENER, ""), PROMISE_TEXT_MAX_LENGTH);

  return promised === "" ? FALLBACK_PROMISE_TEXT : String.capitalize(promised);
};

export const takesBack = (text: string) => TAKE_BACK.test(normalizedText(text));

export const releases = (text: string) => {
  const normalized = normalizedText(text);

  return PROMISE_RELEASE.test(normalized) && !PROMISE_NOT_RELEASE.test(normalized);
};
