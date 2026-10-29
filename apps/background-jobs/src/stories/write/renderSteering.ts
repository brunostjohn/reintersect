import type { StorySteerKind } from "@reintersect/effect/schema";
import type { StoryGuidanceLine, StoryRecentEdit } from "#stories/write/types";
import { Array, DateTime, Option, pipe } from "effect";
import { StoryGuidanceOrigin } from "#stories/write/types";

const STEER_QUOTE_MAX_CHARS = 200;

const STEER_NOUNS: Readonly<Record<StorySteerKind, string>> = {
  edit: "edit",
  highlight: "highlight",
  prompt: "request",
  sourceAdded: "added source",
  sourceRemoved: "removed source",
  merge: "merge",
  split: "split",
  rename: "rename",
  dismiss: "dismissal",
  restore: "restore",
  statusSet: "status change",
  guidanceEdit: "guidance edit",
  gateChanged: "visibility change",
};

const day = (at: DateTime.Utc) =>
  DateTime.formatUtc(at, { day: "numeric", month: "short", locale: "en-GB" });

const clipped = (text: string) =>
  text.length > STEER_QUOTE_MAX_CHARS
    ? `"${text.slice(0, STEER_QUOTE_MAX_CHARS - 1).trimEnd()}…"`
    : `"${text}"`;

const originLabel = (origin: StoryGuidanceOrigin) =>
  StoryGuidanceOrigin.$match(origin, {
    Person: ({ name, at }) => `written by ${name} on ${day(at)}`,
    Steer: ({ name, kind, at }) => `from ${name}'s ${STEER_NOUNS[kind]} on ${day(at)}`,
    Distilled: ({ at }) => `distilled on ${day(at)}`,
  });

const kindLabel = ({ kind, assertedAt }: StoryGuidanceLine) =>
  Option.match(assertedAt, {
    onNone: () => kind,
    onSome: (at) => `${kind} as of ${day(at)}`,
  });

export const renderGuidance = (lines: ReadonlyArray<StoryGuidanceLine>) =>
  Array.join(
    Array.map(
      lines,
      (line, index) =>
        `- [g${index + 1}] ${kindLabel(line)}, ${originLabel(line.origin)}: ${line.text}`,
    ),
    "\n",
  );

const editChange = ({ instruction, before, after }: StoryRecentEdit) =>
  pipe(
    Option.map(instruction, (text) => `asked ${clipped(text)}`),
    Option.orElse(() =>
      Option.map(
        Option.all([before, after]),
        ([from, to]) => `${clipped(from)} became ${clipped(to)}`,
      ),
    ),
    Option.orElse(() => Option.map(before, (text) => `deleted ${clipped(text)}`)),
    Option.orElse(() => Option.map(after, (text) => `wrote ${clipped(text)}`)),
    Option.getOrElse(() => "no text"),
  );

export const renderEdits = (edits: ReadonlyArray<StoryRecentEdit>) =>
  Array.join(
    Array.map(edits, (edit) => {
      const target = Option.match(edit.blockId, {
        onNone: () => "",
        onSome: (blockId) => ` on ${blockId}`,
      });

      return `- ${edit.name}'s ${STEER_NOUNS[edit.kind]}${target} on ${day(edit.at)}: ${editChange(edit)}`;
    }),
    "\n",
  );
