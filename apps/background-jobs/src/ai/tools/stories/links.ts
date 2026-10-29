import type {
  ProvenanceMessageSourceKind,
  ProvenanceResourceSource,
  ProvenanceSource,
} from "@reintersect/tiptap/isomorphic";
import { type Prisma, PrismaService } from "@reintersect/database";
import {
  getAgentConversationPermalink,
  getChatMessagePermalink,
  getConversationPermalink,
  getMessagePermalink,
  getReplyPermalink,
  parseReintersectCallRef,
} from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import { readableCallsWhere } from "#ai/calls/index";
import {
  Audience,
  pairMessageWhere,
  readableCircleWhere,
  sharedRepliesOnly,
  ToolAudience,
} from "#ai/tools/audience";
import { isChatMessage, MESSAGE_LINK_SELECT } from "#ai/tools/conversationReplies";
import { readableAgentChatWhere } from "#ai/tools/stories/access";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";
import { provenanceKey } from "#stories/write/blockList";

type SourceKind = ProvenanceSource["kind"];

const TEAM_SLUG_SELECT = { team: { select: { slug: true } } } as const;

export const storyPermalink = (storyId: string, origin = appUrl) =>
  new URL(`/stories/${encodeURIComponent(storyId)}`, origin).toString();

const CODING_SESSIONS_PATH = "/settings/agents/memory";

const refsOf = (sources: ReadonlyArray<ProvenanceSource>, kinds: ReadonlyArray<SourceKind>) =>
  Array.dedupe(
    Array.filterMap(sources, (source) =>
      Option.liftPredicate(source.ref, () => Array.contains(kinds, source.kind)),
    ),
  );

const callIdsOf = (sources: ReadonlyArray<ProvenanceSource>) =>
  Array.dedupe(
    Array.filterMap(sources, (source) =>
      source.kind === "resource" && source.provider === "reintersect"
        ? parseReintersectCallRef(source.ref)
        : Option.none(),
    ),
  );

const loadWhenAny = <A, E, R>(
  ids: ReadonlyArray<string>,
  load: (ids: Array<string>) => Effect.Effect<ReadonlyArray<A>, E, R>,
) =>
  Array.match(ids, {
    onEmpty: () => Effect.succeed(Array.empty<A>()),
    onNonEmpty: (present) => load([...present]),
  });

export const sourceLinks = Effect.fn("ai.tools.stories.sourceLinks")(function* (
  sources: ReadonlyArray<ProvenanceSource>,
) {
  const db = yield* PrismaService;
  const currentUser = yield* CurrentUser;
  const audience = yield* ToolAudience;

  const team = yield* readableCircleWhere(currentUser);
  const agentChat = yield* readableAgentChatWhere;
  const callAccess = yield* readableCallsWhere;
  const sharedOnly = yield* sharedRepliesOnly;
  const dmScope = Audience.$match(audience, {
    Caller: () =>
      Option.some<Prisma.MemberChatMessageWhereInput>({
        OR: [{ fromMemberId: currentUser.memberId }, { toMemberId: currentUser.memberId }],
      }),
    Circle: () => Option.none<Prisma.MemberChatMessageWhereInput>(),
    Pair: (pair) => Option.some<Prisma.MemberChatMessageWhereInput>(pairMessageWhere(pair)),
  });

  const posts = yield* loadWhenAny(refsOf(sources, ["post"]), (ids) =>
    db.teamMessageBoardPost.findMany({
      where: { id: { in: ids }, team },
      select: { id: true, ...TEAM_SLUG_SELECT },
    }),
  );
  const comments = yield* loadWhenAny(refsOf(sources, ["reply", "chat_message"]), (ids) =>
    db.teamMessageBoardPostComment.findMany({
      where: {
        id: { in: ids },
        AND: [
          { OR: [{ team }, { post: { team } }] },
          ...(sharedOnly ? [CONNECT_SHARED_REPLY_WHERE] : []),
        ],
      },
      select: {
        ...MESSAGE_LINK_SELECT,
        ...TEAM_SLUG_SELECT,
        post: { select: { id: true, ...TEAM_SLUG_SELECT } },
      },
    }),
  );
  const decisions = yield* loadWhenAny(refsOf(sources, ["decision", "resolution_note"]), (ids) =>
    db.teamMessageBoardPostDecision.findMany({
      where: { id: { in: ids }, post: { team } },
      select: { id: true, post: { select: { id: true, ...TEAM_SLUG_SELECT } } },
    }),
  );
  const directMessages = yield* Option.match(dmScope, {
    onNone: () => Effect.succeed([]),
    onSome: (scope) =>
      loadWhenAny(refsOf(sources, ["dm_message"]), (ids) =>
        db.memberChatMessage.findMany({
          where: { AND: [scope, { id: { in: ids } }] },
          select: { id: true, fromMemberId: true, toMemberId: true },
        }),
      ),
  });
  const answers = yield* loadWhenAny(refsOf(sources, ["agent_message"]), (ids) =>
    db.memberAgentConversationAssistantMessage.findMany({
      where: { id: { in: ids }, conversation: agentChat },
      select: { id: true, conversationId: true },
    }),
  );
  const calls = yield* loadWhenAny(callIdsOf(sources), (ids) =>
    db.call.findMany({ where: { AND: [callAccess, { id: { in: ids } }] }, select: { id: true } }),
  );
  const ownSessionRefs = Audience.$is("Caller")(audience)
    ? refsOf(sources, ["coding_session"])
    : [];
  const codingSessions = yield* loadWhenAny(ownSessionRefs, (ids) =>
    db.agentCodingSession.findMany({
      where: { id: { in: ids }, organizationId: currentUser.orgId, memberId: currentUser.memberId },
      select: { id: true },
    }),
  );

  const commentLinks = HashMap.fromIterable(
    Array.filterMap(comments, (row) =>
      Option.map(
        isChatMessage(row)
          ? Option.map(Option.fromNullable(row.team ?? row.post?.team), ({ slug }) =>
              getChatMessagePermalink({ origin: appUrl, teamSlug: slug, messageId: row.id }),
            )
          : Option.map(Option.fromNullable(row.post), (post) =>
              getReplyPermalink({
                origin: appUrl,
                parentReplyId: row.repliesToId,
                postId: post.id,
                replyId: row.id,
                teamSlug: post.team.slug,
              }),
            ),
        (url) => [row.id, url] as const,
      ),
    ),
  );
  const decisionLinks = HashMap.fromIterable(
    Array.map(
      decisions,
      ({ id, post }) =>
        [
          id,
          getConversationPermalink({ origin: appUrl, postId: post.id, teamSlug: post.team.slug }),
        ] as const,
    ),
  );
  const messageLinks = {
    post: HashMap.fromIterable(
      Array.map(
        posts,
        ({ id, team: circle }) =>
          [
            id,
            getConversationPermalink({ origin: appUrl, postId: id, teamSlug: circle.slug }),
          ] as const,
      ),
    ),
    reply: commentLinks,
    chat_message: commentLinks,
    decision: decisionLinks,
    resolution_note: decisionLinks,
    dm_message: HashMap.fromIterable(
      Array.map(
        directMessages,
        ({ id, fromMemberId, toMemberId }) =>
          [
            id,
            getMessagePermalink({
              origin: appUrl,
              personId: fromMemberId === currentUser.memberId ? toMemberId : fromMemberId,
              messageId: id,
            }),
          ] as const,
      ),
    ),
    agent_message: HashMap.fromIterable(
      Array.map(
        answers,
        ({ id, conversationId }) =>
          [id, getAgentConversationPermalink({ origin: appUrl, conversationId })] as const,
      ),
    ),
    coding_session: HashMap.fromIterable(
      Array.map(
        codingSessions,
        ({ id }) => [id, new URL(CODING_SESSIONS_PATH, appUrl).toString()] as const,
      ),
    ),
  } satisfies Readonly<Record<ProvenanceMessageSourceKind, HashMap.HashMap<string, string>>>;
  const readableCallIds = HashSet.fromIterable(Array.map(calls, ({ id }) => id));
  const resourceLink = (source: ProvenanceResourceSource) =>
    Option.liftPredicate(
      source.url,
      () =>
        source.provider === "reintersect" &&
        Option.exists(parseReintersectCallRef(source.ref), (callId) =>
          HashSet.has(readableCallIds, callId),
        ),
    );
  const linkOf = (source: ProvenanceSource) =>
    source.kind === "resource"
      ? resourceLink(source)
      : HashMap.get(messageLinks[source.kind], source.ref);

  return HashMap.fromIterable(
    Array.filterMap(sources, (source) =>
      Option.map(linkOf(source), (url) => [provenanceKey(source), url] as const),
    ),
  );
});
