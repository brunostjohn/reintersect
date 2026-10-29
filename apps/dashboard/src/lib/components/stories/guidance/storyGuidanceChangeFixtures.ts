import type { StoryGuidanceRow } from "@reintersect/zero";
import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
import type { StoryGuidanceReads } from "./storyGuidanceFixtures";
import { gateColumns } from "@reintersect/zero/helpers";
import {
  STORY_GUIDANCE_FULL_MESSAGE,
  StoryAddGuidanceArgsSchema,
  StoryEditGuidanceArgsSchema,
} from "@reintersect/zero/mutations";
import { Array, Match, Option, Schema } from "effect";
import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
import { guidanceRow } from "./storyGuidanceFixtures";

export type StoryGuidanceFailure = "save" | "add" | "full";

interface GuidanceFailureOptions {
  readonly fail: StoryGuidanceFailure | undefined;
  readonly mutatorName: string;
}

interface ApplyGuidanceOptions extends StoryZeroMutation {
  readonly reads: StoryGuidanceReads;
}

const DROPPED = "The sync connection dropped";

const rowsOf = (reads: StoryGuidanceReads) =>
  Match.value(reads).pipe(
    Match.when("empty", (): ReadonlyArray<StoryGuidanceRow> => []),
    Match.when("loading", () => undefined),
    Match.when("error", () => undefined),
    Match.orElse((rows) => rows),
  );

const edited = (rows: ReadonlyArray<StoryGuidanceRow>, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(StoryEditGuidanceArgsSchema)(args), {
    onNone: () => rows,
    onSome: ({ guidanceId, change }) =>
      Match.value(change).pipe(
        Match.tag("edit", ({ text }) =>
          Array.map(rows, (row) =>
            row.id === guidanceId
              ? {
                  ...row,
                  text,
                  authorKind: "person" as const,
                  authorMemberId: row.authorMemberId ?? STORY_ZERO_SESSION.memberId,
                  editedByMemberId: STORY_ZERO_SESSION.memberId,
                }
              : row,
          ),
        ),
        Match.tag("retire", () => Array.filter(rows, (row) => row.id !== guidanceId)),
        Match.exhaustive,
      ),
  });

const added = (rows: ReadonlyArray<StoryGuidanceRow>, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(StoryAddGuidanceArgsSchema)(args), {
    onNone: () => rows,
    onSome: ({ id, gate, kind, text, createdAt }) => [
      ...rows,
      guidanceRow({
        id,
        ...gateColumns(gate),
        kind,
        text,
        authorKind: "person",
        authorMemberId: STORY_ZERO_SESSION.memberId,
        createdAt,
        updatedAt: createdAt,
      }),
    ],
  });

export const guidanceFailure = ({ fail, mutatorName }: GuidanceFailureOptions) =>
  Match.value({ fail, mutatorName }).pipe(
    Match.when({ fail: "save", mutatorName: "stories.editGuidance" }, () => new Error(DROPPED)),
    Match.when({ fail: "add", mutatorName: "stories.addGuidance" }, () => new Error(DROPPED)),
    Match.when(
      { fail: "full", mutatorName: "stories.addGuidance" },
      () => new Error(STORY_GUIDANCE_FULL_MESSAGE),
    ),
    Match.orElse(() => undefined),
  );

export const applyGuidanceChange = ({ reads, mutatorName, args }: ApplyGuidanceOptions) =>
  Option.match(Option.fromNullable(rowsOf(reads)), {
    onNone: () => reads,
    onSome: (rows) =>
      Match.value(mutatorName).pipe(
        Match.when("stories.editGuidance", () => edited(rows, args)),
        Match.when("stories.addGuidance", () => added(rows, args)),
        Match.orElse(() => reads),
      ),
  });
