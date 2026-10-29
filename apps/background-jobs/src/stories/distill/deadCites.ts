import type { StoryCitationRef } from "@reintersect/effect/schema";
import type { DeadCitesOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import {
  agentChatSourceKey,
  callSourceKey,
  codingSessionSourceKey,
  conversationSourceKey,
  decisionSourceKey,
  dmPairSourceKeyPrefix,
} from "@reintersect/effect/schema";
import { Array, Effect, HashMap, HashSet, Match, Option } from "effect";
import { whenAny } from "#stories/assign/rows";
import { citationRefOf } from "#stories/write/nodes";

interface CitedRef {
  readonly key: string;
  readonly ref: StoryCitationRef;
}

const COMMENT_KINDS: ReadonlyArray<StoryCitationRef["kind"]> = ["reply", "chatMessage"];

const idsOf = (cited: ReadonlyArray<CitedRef>, kinds: ReadonlyArray<StoryCitationRef["kind"]>) =>
  Array.dedupe(
    Array.filterMap(cited, ({ ref }) =>
      Option.liftPredicate(ref.id, () => Array.contains(kinds, ref.kind)),
    ),
  );

const postsOf = (rows: ReadonlyArray<{ readonly id: string; readonly postId: string | null }>) =>
  HashMap.fromIterable(
    Array.filterMap(rows, ({ id, postId }) =>
      Option.map(Option.fromNullable(postId), (post) => [id, conversationSourceKey(post)] as const),
    ),
  );

export const loadDeadCites = Effect.fn("stories.distill.deadCites")(function* ({
  organizationId,
  storyId,
  evidence,
}: DeadCitesOptions) {
  const db = yield* PrismaService;

  const sources = yield* db.storySource.findMany({
    where: { storyId, organizationId },
    select: { sourceKey: true, state: true },
  });

  if (Array.every(sources, ({ state }) => state === "active")) return HashSet.empty<string>();

  const cited = Array.filterMap(Array.fromIterable(evidence.values()), ({ key, provenance }) =>
    Option.map(citationRefOf(provenance), (ref): CitedRef => ({ key, ref })),
  );
  const commentIds = idsOf(cited, COMMENT_KINDS);
  const decisionIds = idsOf(cited, ["decision"]);
  const callIds = idsOf(cited, ["call"]);
  const answerIds = idsOf(cited, ["agentMessage"]);
  const dmIds = idsOf(cited, ["dmMessage"]);
  const select = { id: true, postId: true } as const;
  const owned = { id: true, conversationId: true } as const;

  const comments = yield* whenAny(
    commentIds,
    db.teamMessageBoardPostComment.findMany({ where: { id: { in: commentIds } }, select }),
  );
  const decisions = yield* whenAny(
    decisionIds,
    db.teamMessageBoardPostDecision.findMany({ where: { id: { in: decisionIds } }, select }),
  );
  const calls = yield* whenAny(
    callIds,
    db.call.findMany({ where: { id: { in: callIds } }, select }),
  );
  const answers = yield* whenAny(
    answerIds,
    db.memberAgentConversationAssistantMessage.findMany({
      where: { id: { in: answerIds } },
      select: owned,
    }),
  );
  const events = yield* whenAny(
    answerIds,
    db.memberAgentConversationEvent.findMany({ where: { id: { in: answerIds } }, select: owned }),
  );
  const dms = yield* whenAny(
    dmIds,
    db.memberChatMessage.findMany({
      where: { id: { in: dmIds } },
      select: { id: true, fromMemberId: true, toMemberId: true },
    }),
  );

  const states = HashMap.fromIterable(
    Array.map(sources, ({ sourceKey, state }) => [sourceKey, state] as const),
  );
  const commentPosts = postsOf(comments);
  const decisionPosts = postsOf(decisions);
  const callPosts = postsOf(calls);
  const chats = HashMap.fromIterable(
    Array.map(
      [...answers, ...events],
      ({ id, conversationId }) => [id, agentChatSourceKey(conversationId)] as const,
    ),
  );
  const pairs = HashMap.fromIterable(
    Array.map(
      dms,
      ({ id, fromMemberId, toMemberId }) =>
        [id, dmPairSourceKeyPrefix(fromMemberId, toMemberId)] as const,
    ),
  );
  const pairSources = (prefix: string) =>
    Array.filter(
      Array.map(sources, ({ sourceKey }) => sourceKey),
      (key) => key.startsWith(prefix),
    );

  const containersOf = ({ kind, id }: StoryCitationRef) =>
    Match.value(kind).pipe(
      Match.when("conversation", () => [conversationSourceKey(id)]),
      Match.whenOr("reply", "chatMessage", () => Option.toArray(HashMap.get(commentPosts, id))),
      Match.when("decision", () => [
        decisionSourceKey(id),
        ...Option.toArray(HashMap.get(decisionPosts, id)),
      ]),
      Match.when("call", () => [callSourceKey(id), ...Option.toArray(HashMap.get(callPosts, id))]),
      Match.when("agentMessage", () => Option.toArray(HashMap.get(chats, id))),
      Match.when("dmMessage", () =>
        Option.match(HashMap.get(pairs, id), { onNone: () => [], onSome: pairSources }),
      ),
      Match.when("codingSession", () => [codingSessionSourceKey(id)]),
      Match.orElse(() => Array.empty<string>()),
    );

  const dead = Array.filterMap(cited, ({ key, ref }) => {
    const held = Array.filterMap(containersOf(ref), (sourceKey) => HashMap.get(states, sourceKey));

    return Option.liftPredicate(
      key,
      () => Array.isNonEmptyReadonlyArray(held) && Array.every(held, (state) => state !== "active"),
    );
  });

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.distill.cited": cited.length,
    "stories.distill.dead_cites": dead.length,
  });

  return HashSet.fromIterable(dead);
});
