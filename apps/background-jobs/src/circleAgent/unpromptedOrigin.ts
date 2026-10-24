import type { CircleAgentRosterMember } from "./contextTypes";
import type { ConversationRef, LoadedDetection } from "./unpromptedMaterial";
import type { CircleAgentUnpromptedTurnPayload } from "./unpromptedTypes";
import { Array, Effect, Match, Option } from "effect";
import { UnpromptedOriginMaterial } from "./contextTypes";
import {
  loadConversationRefs,
  loadJoinedMembers,
  loadNamedMembers,
  loadRoutineBrief,
  loadWatchMatches,
} from "./unpromptedMaterial";

export interface LoadedUnpromptedOrigin {
  readonly origin: UnpromptedOriginMaterial;
  readonly citations: ReadonlyArray<string>;
  readonly mentionable: ReadonlyArray<CircleAgentRosterMember>;
  readonly query: string;
  readonly title: string;
}

export interface LoadUnpromptedOriginOptions {
  readonly payload: CircleAgentUnpromptedTurnPayload;
  readonly detection: Option.Option<LoadedDetection>;
  readonly allowedCircleIds: ReadonlyArray<string>;
  readonly otherBrief: Option.Option<string>;
}

const refFor = (refs: ReadonlyArray<ConversationRef>, postId: string) =>
  Array.findFirst(refs, (ref) => ref.postId === postId);

const proactiveOrigin = Effect.fn("circleAgent.unprompted.proactiveOrigin")(function* ({
  payload,
  detection,
  allowedCircleIds,
}: LoadUnpromptedOriginOptions) {
  const postIds = payload.anchor._tag === "Thread" ? [payload.anchor.postId] : [];
  const refs = yield* loadConversationRefs({ postIds, allowedCircleIds });
  const found = Option.all({ detected: detection, ref: Array.head(refs) });

  return yield* Effect.transposeMapOption(found, ({ detected, ref }) =>
    loadNamedMembers({
      organizationId: payload.organizationId,
      memberIds: detected.detection.candidateMemberIds,
    }).pipe(
      Effect.map(
        (mentionable): LoadedUnpromptedOrigin => ({
          origin: UnpromptedOriginMaterial.Reason({ brief: detected.detection.brief }),
          citations: detected.detection.citations,
          mentionable,
          query: detected.detection.brief,
          title: ref.title,
        }),
      ),
    ),
  );
});

const overlapOrigin = Effect.fn("circleAgent.unprompted.overlapOrigin")(function* ({
  payload,
  detection,
  allowedCircleIds,
  otherBrief,
}: LoadUnpromptedOriginOptions) {
  const { anchor } = payload;

  if (anchor._tag !== "Overlap") return Option.none<LoadedUnpromptedOrigin>();

  const refs = yield* loadConversationRefs({
    postIds: [anchor.homePostId, anchor.otherPostId],
    allowedCircleIds,
  });
  const found = Option.all({
    detected: detection,
    home: refFor(refs, anchor.homePostId),
    other: refFor(refs, anchor.otherPostId),
    otherBrief,
  });

  return yield* Effect.transposeMapOption(found, ({ detected, home, other, otherBrief: brief }) =>
    loadNamedMembers({
      organizationId: payload.organizationId,
      memberIds: detected.detection.candidateMemberIds,
    }).pipe(
      Effect.map(
        (mentionable): LoadedUnpromptedOrigin => ({
          origin: UnpromptedOriginMaterial.Overlap({
            brief: detected.detection.brief,
            home: { ...home, brief: Option.none() },
            other: { ...other, brief: Option.some(brief) },
          }),
          citations: Array.dedupe([
            ...detected.detection.citations,
            home.permalink,
            other.permalink,
          ]),
          mentionable,
          query: detected.detection.brief,
          title: home.title,
        }),
      ),
    ),
  );
});

interface RoutineRef {
  readonly routineId: string;
  readonly plannedAt: number;
}

const routineOrigin = Effect.fn("circleAgent.unprompted.routineOrigin")(function* (
  { routineId, plannedAt }: RoutineRef,
  { payload }: LoadUnpromptedOriginOptions,
) {
  const routine = yield* loadRoutineBrief({ routineId, circleId: payload.circleId });

  if (Option.isNone(routine)) return Option.none<LoadedUnpromptedOrigin>();

  const mentionable = yield* loadJoinedMembers(payload.circleId);

  return Option.some<LoadedUnpromptedOrigin>({
    origin: UnpromptedOriginMaterial.Routine({
      title: routine.value.title,
      instruction: routine.value.instruction,
      plannedAt: new Date(plannedAt),
    }),
    citations: [],
    mentionable,
    query: routine.value.instruction,
    title: routine.value.title,
  });
});

interface WatchRef {
  readonly watchId: string;
  readonly hitIds: ReadonlyArray<string>;
}

const watchOrigin = Effect.fn("circleAgent.unprompted.watchOrigin")(function* (
  { watchId, hitIds }: WatchRef,
  { payload, allowedCircleIds }: LoadUnpromptedOriginOptions,
) {
  const watch = yield* loadWatchMatches({ watchId, circleId: payload.circleId, hitIds });
  const refs = yield* Effect.transposeMapOption(watch, (row) =>
    loadConversationRefs({
      postIds: Array.map(row.hits, ({ postId }) => postId),
      allowedCircleIds,
    }),
  );
  const found = Option.all({
    matched: watch,
    hits: Option.filter(refs, Array.isNonEmptyReadonlyArray),
  });

  if (Option.isNone(found)) return Option.none<LoadedUnpromptedOrigin>();

  const mentionable = yield* loadJoinedMembers(payload.circleId);
  const { matched, hits } = found.value;

  return Option.some<LoadedUnpromptedOrigin>({
    origin: UnpromptedOriginMaterial.Watch({
      topic: matched.topic,
      description: matched.description,
      hits: Array.map(hits, ({ title, permalink }) => ({ title, permalink })),
    }),
    citations: Array.map(hits, ({ permalink }) => permalink),
    mentionable,
    query: `${matched.topic}. ${matched.description}`,
    title: matched.topic,
  });
});

export const loadUnpromptedOrigin = (options: LoadUnpromptedOriginOptions) =>
  Match.value(options.payload.origin).pipe(
    Match.tagsExhaustive({
      Proactive: () => proactiveOrigin(options),
      Overlap: () => overlapOrigin(options),
      Routine: (routine) => routineOrigin(routine, options),
      Watch: (watch) => watchOrigin(watch, options),
    }),
  );
