import { ACKNOWLEDGEMENT, GREETING, LAUGHTER, THANKS } from "@reintersect/chat-structuring/acts";
import { Array, Duration, Option, Order, pipe } from "effect";

export const DM_WINDOW_GAP = Duration.hours(8);

export const DM_WINDOW_MAX_SPAN = Duration.days(3);

export const DM_WINDOW_MAX_MESSAGES = 40;

export interface DmWindowPosition {
  readonly id: string;
  readonly atMs: number;
}

export interface DmWindowMessage extends DmWindowPosition {
  readonly authorId: string;
  readonly text: string;
}

export interface DmWindow {
  readonly firstMessageId: string;
  readonly startedAtMs: number;
  readonly lastAtMs: number;
  readonly messages: Array.NonEmptyReadonlyArray<DmWindowMessage>;
}

const GAP_MS = Duration.toMillis(DM_WINDOW_GAP);

const SPAN_MS = Duration.toMillis(DM_WINDOW_MAX_SPAN);

const PHATIC_OPENERS = [GREETING, THANKS, LAUGHTER, ACKNOWLEDGEMENT];

const MAX_LEADING_OPENERS = 8;

const LEADING_NOISE = /^[^\p{L}\p{N}]+/u;

const WORD = /[\p{L}\p{N}]/u;

const chronological = Order.combine(
  Order.mapInput(Order.number, ({ atMs }: DmWindowPosition) => atMs),
  Order.mapInput(Order.string, ({ id }: DmWindowPosition) => id),
);

const atOrAfter = Order.greaterThanOrEqualTo(chronological);

const openWindow = (message: DmWindowMessage): DmWindow => ({
  firstMessageId: message.id,
  startedAtMs: message.atMs,
  lastAtMs: message.atMs,
  messages: [message],
});

const extendWindow = (window: DmWindow, message: DmWindowMessage): DmWindow => ({
  ...window,
  lastAtMs: message.atMs,
  messages: Array.append(window.messages, message),
});

const startsNewWindow = (window: DmWindow, message: DmWindowMessage) =>
  message.atMs - window.lastAtMs >= GAP_MS ||
  message.atMs - window.startedAtMs >= SPAN_MS ||
  window.messages.length >= DM_WINDOW_MAX_MESSAGES;

export const sessionizeDmMessages = (messages: ReadonlyArray<DmWindowMessage>) =>
  Array.reduce(Array.sort(messages, chronological), Array.empty<DmWindow>(), (windows, message) =>
    Option.match(Array.last(windows), {
      onNone: () => [openWindow(message)],
      onSome: (current) =>
        startsNewWindow(current, message)
          ? Array.append(windows, openWindow(message))
          : Array.append(Array.dropRight(windows, 1), extendWindow(current, message)),
    }),
  );

export const sessionMessagesFrom = (
  messages: ReadonlyArray<DmWindowMessage>,
  from: DmWindowPosition,
) => {
  const sorted = Array.sort(messages, chronological);
  const opensSession = (message: DmWindowMessage, index: number) =>
    !Option.exists(
      Array.get(sorted, index - 1),
      (previous) => message.atMs - previous.atMs < GAP_MS,
    );

  return Option.match(
    Array.findFirstIndex(sorted, (message) => atOrAfter(message, from)),
    {
      onNone: () => Array.empty<DmWindowMessage>(),
      onSome: (first) =>
        Array.drop(
          sorted,
          Option.getOrElse(
            Array.findLastIndex(Array.take(sorted, first + 1), opensSession),
            () => 0,
          ),
        ),
    },
  );
};

const withoutOpener = (text: string) =>
  pipe(
    Array.findFirst(PHATIC_OPENERS, (opener) => text.search(opener) === 0),
    Option.match({
      onNone: () => text,
      onSome: (opener) => text.replace(opener, "").replace(LEADING_NOISE, ""),
    }),
  );

const withoutOpeners = (text: string) =>
  Array.reduce(Array.range(1, MAX_LEADING_OPENERS), text, withoutOpener);

export const nonGreetingWordCount = (text: string) =>
  pipe(
    withoutOpeners(text.toLowerCase().replace(LEADING_NOISE, "")).split(/\s+/),
    Array.filter((word) => WORD.test(word)),
    Array.length,
  );
