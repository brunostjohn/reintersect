import type { StoryCitationRef } from "@reintersect/effect/schema";
import type { BriefDiscordContentOptions } from "./types.ts";
import { Array, Effect, HashMap, Option } from "effect";
import { loadStoriesContent } from "#stories/distill/discord";
import { hasDiscordContent } from "#stories/write/discordContent";
import { briefReadOf } from "./material.ts";
import { briefReadKey } from "./now.ts";

const MESSAGE_REF_KINDS: ReadonlyArray<StoryCitationRef["kind"]> = [
  "message",
  "reply",
  "chatMessage",
];

const idsOf = (refs: ReadonlyArray<StoryCitationRef>, kinds: ReadonlyArray<string>) =>
  Array.filterMap(refs, ({ kind, id }) =>
    Option.liftPredicate(id, () => Array.contains(kinds, kind)),
  );

export const briefHasDiscordContent = Effect.fn("stories.brief.discordContent")(function* ({
  organizationId,
  viewer,
  nowLines,
}: BriefDiscordContentOptions) {
  const stored = yield* loadStoriesContent({
    organizationId,
    storyIds: Array.map(viewer.stories, ({ id }) => id),
  });

  const refs = Array.flatMap(viewer.stories, (story) => [
    ...Option.match(story.whereStands, { onNone: () => [], onSome: (line) => line.refs }),
    ...Array.flatMap(story.phaseChanges, (change) => change.refs),
    ...Array.flatMap(
      Option.getOrElse(HashMap.get(nowLines, briefReadKey(briefReadOf(viewer, story))), () => []),
      (line) => line.refs,
    ),
  ]);

  return yield* hasDiscordContent({
    postIds: Array.dedupe([...stored.postIds, ...idsOf(refs, ["conversation"])]),
    messageIds: Array.dedupe([...stored.messageIds, ...idsOf(refs, MESSAGE_REF_KINDS)]),
    decisionIds: Array.dedupe([...stored.decisionIds, ...idsOf(refs, ["decision"])]),
  });
});
