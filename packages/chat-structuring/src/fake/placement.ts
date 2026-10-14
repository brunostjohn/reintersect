import type { DerivedOptions, FakePass, FakeStructuringEvent } from "./types.ts";
import { Array, Option, pipe, Record, String } from "effect";
import { SMALLTALK } from "#contract/index";
import {
  type ChatScript,
  type Gold,
  type Prng,
  type ScriptMessage,
  scriptMessages,
  sortByTime,
} from "#script/index";
import {
  BATCH_DELAY_MS,
  jittered,
  PLACE_DELAY_MS,
  RECHECK_DELAY_MS,
  TITLE_DELAY_MS,
} from "./timing.ts";

const ACK_MAX_LENGTH = 12;

const ACK_MAX_WORDS = 3;

export const isAck = (text: string) =>
  String.trim(text).length <= ACK_MAX_LENGTH &&
  Array.filter(String.split(String.trim(text), /\s+/), String.isNonEmpty).length <= ACK_MAX_WORDS;

interface LabelOptions {
  readonly message: ScriptMessage;
  readonly label: Gold;
  readonly atMs: number;
  readonly pass: FakePass;
  readonly provisional: boolean;
}

const labelled = ({
  message,
  label,
  atMs,
  pass,
  provisional,
}: LabelOptions): FakeStructuringEvent =>
  label === SMALLTALK
    ? { kind: "smalltalk", atMs, messageId: message.id, pass, provisional }
    : { kind: "filed", atMs, messageId: message.id, conversation: label, pass, provisional };

export const placements = (script: ChatScript, prng: Prng) => {
  const mistakes = new Map(
    Array.map(script.mistakes, (mistake) => [mistake.messageId, mistake] as const),
  );

  return Array.flatMap(scriptMessages(script), (message): ReadonlyArray<FakeStructuringEvent> => {
    if (message.pane || message.threadRootId !== undefined) {
      return [
        labelled({
          message,
          label: message.gold,
          atMs: message.atMs,
          pass: "explicit",
          provisional: false,
        }),
      ];
    }

    return Option.match(Option.fromNullable(mistakes.get(message.id)), {
      onSome: ({ assignedTo, fixedBy }): ReadonlyArray<FakeStructuringEvent> => {
        const atMs = message.atMs + jittered(prng, PLACE_DELAY_MS);
        const wrong = labelled({
          message,
          label: assignedTo,
          atMs,
          pass: "place",
          provisional: true,
        });
        const recheckAtMs = message.atMs + jittered(prng, RECHECK_DELAY_MS);

        return fixedBy === "recheck"
          ? [
              wrong,
              {
                kind: "moved",
                atMs: recheckAtMs,
                messageId: message.id,
                from: assignedTo,
                to: message.gold,
              },
            ]
          : [wrong];
      },
      onNone: () => {
        const slow = message.hard || isAck(message.text);
        const atMs = message.atMs + jittered(prng, slow ? BATCH_DELAY_MS : PLACE_DELAY_MS);

        return [
          labelled({
            message,
            label: message.gold,
            atMs,
            pass: slow ? "batch" : "place",
            provisional: false,
          }),
        ];
      },
    });
  });
};

export const targetOf = (event: FakeStructuringEvent) => {
  if (event.kind === "filed") return Option.some(event.conversation);
  if (event.kind === "moved" && event.to !== SMALLTALK) return Option.some(event.to);

  return Option.none<string>();
};

export const withOpenings = (events: ReadonlyArray<FakeStructuringEvent>) => {
  const sorted = sortByTime(events);
  const openers = pipe(
    Array.filterMap(sorted, (event) => Option.map(targetOf(event), (key) => [key, event] as const)),
    Array.dedupeWith(([a], [b]) => a === b),
    Array.map(([conversation, event]) => [event, conversation] as const),
    (entries) => new Map(entries),
  );

  return Array.flatMap(
    sorted,
    (event): ReadonlyArray<FakeStructuringEvent> =>
      Option.match(Option.fromNullable(openers.get(event)), {
        onNone: () => [event],
        onSome: (conversation): ReadonlyArray<FakeStructuringEvent> => [
          { kind: "opened", atMs: event.atMs, conversation },
          event,
        ],
      }),
  );
};

export const titles = ({ script, placed, prng }: DerivedOptions) => {
  const goldTitles = new Map(
    Array.map(script.conversations, ({ key, title }) => [key, title] as const),
  );

  return pipe(
    Array.filterMap(placed, (event) =>
      Option.map(targetOf(event), (key) => [key, event.atMs] as const),
    ),
    Array.groupBy(([key]) => key),
    Record.toEntries,
    Array.filterMap(([conversation, entries]) =>
      Option.map(
        Array.get(entries, 1),
        ([, atMs]): FakeStructuringEvent => ({
          kind: "titled",
          atMs: atMs + jittered(prng, TITLE_DELAY_MS),
          conversation,
          title: goldTitles.get(conversation) ?? conversation,
        }),
      ),
    ),
  );
};
