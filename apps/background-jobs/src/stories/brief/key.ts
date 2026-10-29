import type { StoryTaskFailedError } from "#stories/task/errors";
import type { StoryBriefKeyGroup, StoryBriefKeyOutcome, StoryBriefReading } from "./types.ts";
import { Array, Effect, HashSet, Number, Option } from "effect";
import { briefHasDiscordContent } from "./discord.ts";
import { writeKeyBrief } from "./draft.ts";
import { briefMaterialOf } from "./material.ts";
import { saveGroupBriefs } from "./save.ts";
import { sentencesVisibleTo } from "./sentences.ts";
import { briefNeedsPrivacy, passesGateFor, readableRefsFor } from "./viewers.ts";

export interface BriefKeyOptions {
  readonly organizationId: string;
  readonly windowEndedAt: number;
  readonly nowMs: number;
  readonly group: StoryBriefKeyGroup;
  readonly reading: StoryBriefReading;
}

export const briefKey = Effect.fn("stories.brief.key")(function* ({
  organizationId,
  windowEndedAt,
  nowMs,
  group,
  reading,
}: BriefKeyOptions) {
  const { stories, access, nowLines, messagePosts, briefed } = reading;
  const viewer = Array.headNonEmpty(group.viewers);
  const draft = yield* Option.match(group.fresh, {
    onSome: Effect.succeed,
    onNone: () =>
      Effect.flatMap(
        briefHasDiscordContent({ organizationId, viewer, nowLines }),
        (discordContent) =>
          writeKeyBrief({
            organizationId,
            material: briefMaterialOf({ viewer, nowLines, messagePosts, nowMs }),
            privacy: briefNeedsPrivacy(viewer) || discordContent,
          }),
      ),
  });
  const members = Array.filterMap(group.viewers, ({ memberId }) =>
    Option.liftPredicate(
      {
        memberId,
        sentences: sentencesVisibleTo({
          sentences: draft.sentences,
          readable: readableRefsFor({ access, stories, memberId }),
          passes: passesGateFor(access, memberId),
        }),
      },
      ({ sentences }) =>
        Array.isNonEmptyReadonlyArray(sentences) || !HashSet.has(briefed, memberId),
    ),
  );

  yield* Array.match(members, {
    onEmpty: () => Effect.succeed(0),
    onNonEmpty: (rows) =>
      saveGroupBriefs({
        organizationId,
        windowEndedAt,
        signatureKey: group.key,
        draft,
        members: rows,
        generatedAt: nowMs,
      }),
  });

  const briefedMembers = Array.filter(members, ({ sentences }) =>
    Array.isNonEmptyReadonlyArray(sentences),
  );

  return {
    key: group.key,
    members: briefedMembers.length,
    sentences: Number.sumAll(Array.map(briefedMembers, ({ sentences }) => sentences.length)),
    costUsd: draft.costUsd ?? 0,
    unavailable: false,
  } satisfies StoryBriefKeyOutcome;
});

interface KeyFailedOptions {
  readonly organizationId: string;
  readonly key: string;
}

export const keyFailed =
  ({ organizationId, key }: KeyFailedOptions) =>
  ({ reason, model, costUsd }: StoryTaskFailedError) =>
    Effect.as(
      Effect.logWarning("Couldn't write the story brief for one group of readers", {
        organizationId,
        reason,
        model,
      }),
      {
        key,
        members: 0,
        sentences: 0,
        costUsd: costUsd ?? 0,
        unavailable: reason === "unavailable",
      } satisfies StoryBriefKeyOutcome,
    );
