import { Array, Duration, Effect, HashSet, Option } from "effect";
import { STORY_BRIEF_FILL_FRESHNESS } from "./contract.ts";
import { loadBriefedMembers } from "./save.ts";
import { StoryBriefScope, type StoryBriefViewer } from "./types.ts";

const isEveryone = StoryBriefScope.$is("Everyone");

export interface ScopedViewersOptions {
  readonly organizationId: string;
  readonly windowEndedAt: number;
  readonly scope: StoryBriefScope;
  readonly viewers: ReadonlyArray<StoryBriefViewer>;
  readonly briefed: HashSet.HashSet<string>;
}

export const scopedViewers = Effect.fn("stories.brief.scopedViewers")(function* ({
  organizationId,
  windowEndedAt,
  scope,
  viewers,
  briefed,
}: ScopedViewersOptions) {
  const skipped = yield* Effect.if(isEveryone(scope), {
    onTrue: () => loadBriefedMembers({ organizationId, windowEndedAt }),
    onFalse: () => Effect.succeed(briefed),
  });
  const waiting = Array.filter(viewers, ({ memberId }) => !HashSet.has(skipped, memberId));

  return StoryBriefScope.$match(scope, {
    Everyone: () => waiting,
    Missing: () => waiting,
    Viewer: ({ memberId }) =>
      Option.match(
        Array.findFirst(viewers, (viewer) => viewer.memberId === memberId),
        {
          onNone: () => Array.empty<StoryBriefViewer>(),
          onSome: ({ key }) => Array.filter(waiting, (viewer) => viewer.key === key),
        },
      ),
  });
});

export interface FreshWhereOptions {
  readonly scope: StoryBriefScope;
  readonly windowEndedAt: number;
  readonly nowMs: number;
}

export const freshBriefWhere = ({ scope, windowEndedAt, nowMs }: FreshWhereOptions) =>
  isEveryone(scope)
    ? { windowEndedAt: new Date(windowEndedAt) }
    : { generatedAt: { gte: new Date(nowMs - Duration.toMillis(STORY_BRIEF_FILL_FRESHNESS)) } };
