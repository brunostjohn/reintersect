import type {
  StoryBriefKeyGroup,
  StoryBriefLine,
  StoryBriefReading,
  StoryBriefScope,
  StoryBriefStory,
} from "./types.ts";
import { Array, Clock, Config, Effect, HashMap, Option, Record } from "effect";
import { storyCollabServiceSecret } from "#stories/config";
import { keepBriefsReadable } from "./kept.ts";
import { briefKey, keyFailed } from "./key.ts";
import { briefReadsOf } from "./material.ts";
import { readNowLinesOnce } from "./now.ts";
import { loadMessagePosts } from "./refs.ts";
import { loadFreshBrief, loadMembersWithBrief } from "./save.ts";
import { freshBriefWhere, scopedViewers } from "./scope.ts";
import { loadBriefStories } from "./stories.ts";
import { briefViewersOf, loadBriefAccess } from "./viewers.ts";

const STORY_BRIEF_KEY_CONCURRENCY = 4;

const linkableRefs = (
  stories: ReadonlyArray<StoryBriefStory>,
  nowLines: HashMap.HashMap<string, ReadonlyArray<StoryBriefLine>>,
) => [
  ...Array.flatMap(stories, (story) => [
    ...Option.match(story.whereStands, { onNone: () => [], onSome: ({ refs }) => refs }),
    ...Array.flatMap(story.phaseChanges, ({ refs }) => refs),
  ]),
  ...Array.flatMap(Array.fromIterable(HashMap.values(nowLines)), (lines) =>
    Array.flatMap(lines, ({ refs }) => refs),
  ),
];

export interface WriteOrgBriefsOptions {
  readonly organizationId: string;
  readonly windowEndedAt: number;
  readonly scope: StoryBriefScope;
}

export const writeOrgBriefs = Effect.fn("stories.brief.writeOrg")(function* ({
  organizationId,
  windowEndedAt,
  scope,
}: WriteOrgBriefsOptions) {
  const nowMs = yield* Clock.currentTimeMillis;
  const secret = yield* Config.option(storyCollabServiceSecret);

  const stories = yield* loadBriefStories({ organizationId, nowMs });
  const access = yield* loadBriefAccess({ organizationId, stories, sentenceGates: [] });
  const briefed = yield* loadMembersWithBrief(organizationId);
  const viewers = yield* scopedViewers({
    organizationId,
    windowEndedAt,
    scope,
    viewers: briefViewersOf({ secret, organizationId, stories, access }),
    briefed,
  });
  const fresh = freshBriefWhere({ scope, windowEndedAt, nowMs });
  const groups = yield* Effect.forEach(
    Record.toEntries(Array.groupBy(viewers, ({ key }) => key)),
    ([key, members]) =>
      Effect.map(
        loadFreshBrief({ organizationId, signatureKey: key, fresh }),
        (draft): StoryBriefKeyGroup => ({ key, viewers: members, fresh: draft }),
      ),
    { concurrency: STORY_BRIEF_KEY_CONCURRENCY },
  );
  const nowLines = yield* readNowLinesOnce(
    Array.flatMap(groups, ({ viewers: members, fresh: draft }) =>
      Option.isNone(draft) ? briefReadsOf(Array.headNonEmpty(members)) : [],
    ),
  );
  const messagePosts = yield* loadMessagePosts({
    organizationId,
    refs: linkableRefs(stories, nowLines),
  });
  const reading = {
    stories,
    access,
    nowLines,
    messagePosts,
    briefed,
  } satisfies StoryBriefReading;

  yield* Effect.annotateCurrentSpan({
    "stories.brief.scope": scope._tag,
    "stories.brief.stories": stories.length,
    "stories.brief.viewers": viewers.length,
    "stories.brief.keys": groups.length,
    "stories.brief.keyed": Option.isSome(secret),
  });

  const outcomes = yield* Effect.forEach(
    groups,
    (group) =>
      briefKey({ organizationId, windowEndedAt, nowMs, group, reading }).pipe(
        Effect.catchTag("StoryTaskFailedError", keyFailed({ organizationId, key: group.key })),
      ),
    { concurrency: STORY_BRIEF_KEY_CONCURRENCY },
  );

  yield* keepBriefsReadable({ organizationId, windowEndedAt }).pipe(
    Effect.when(() => scope._tag === "Everyone"),
  );

  return outcomes;
});
