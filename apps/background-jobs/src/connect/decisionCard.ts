import type { ConnectPeerKind, Prisma } from "@reintersect/database/generatedClient";
import type { ApplyConnection } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { wakeConnectDrain } from "@reintersect/effect/services/connect";
import { userDisplayName } from "@reintersect/effect/utils";
import { documentNode, headingNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, Either, Option, pipe, String } from "effect";
import { deliveryPolicy } from "#connect/policy";
import { ConnectApplyRowTerminalError } from "#connect/types";

const RATIONALE_MAX_CHARS = 200;

export interface DecisionRef {
  readonly decisionId: string;
  readonly postId: string;
}

export interface DecisionCard {
  readonly title: string;
  readonly rationale: string;
  readonly owners: ReadonlyArray<string>;
  readonly resolvedAt: Date;
}

interface ConversationPeerIdsOptions {
  readonly postId: string;
  readonly objectId: Option.Option<string>;
  readonly peerIds: ReadonlyArray<string>;
}

const conversationPeerIds = Effect.fn("connect.decisionCard.conversationPeers")(function* ({
  postId,
  objectId,
  peerIds,
}: ConversationPeerIdsOptions) {
  const db = yield* PrismaService;

  const replicas = yield* Effect.transposeMapOption(objectId, (id) =>
    db.connectReplica.findMany({
      where: { objectId: id, peerId: { in: [...peerIds] }, state: "live" },
      select: { peerId: true },
    }),
  );
  const pending = yield* db.connectDelivery.findMany({
    where: {
      sourceRowId: postId,
      objectKind: "post",
      op: { in: ["insert", "backfill"] },
      state: "pending",
      targetPeerId: { in: [...peerIds] },
    },
    select: { targetPeerId: true },
  });

  return new Set([
    ...Array.map(Option.getOrElse(replicas, Array.empty), ({ peerId }) => peerId),
    ...Array.map(pending, ({ targetPeerId }) => targetPeerId),
  ]);
});

export const enqueueDecisionDeliveries = Effect.fn("connect.enqueueDecisionDeliveries")(function* ({
  decisionId,
  postId,
}: DecisionRef) {
  const db = yield* PrismaService;

  const decision = yield* db.teamMessageBoardPostDecision.findUnique({
    where: { id: decisionId },
    select: { crossable: true },
  });

  if (decision === null || !decision.crossable) return 0;

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id: postId },
    select: {
      teamId: true,
      appStreamId: true,
      author: { select: { kind: true } },
      connectReplica: { select: { objectId: true } },
    },
  });

  if (post === null) return 0;

  const source = yield* db.teamConnectionPeer.findUnique({
    where: { teamId: post.teamId },
    select: { id: true, connectionId: true, status: true },
  });

  if (source === null || !Array.contains(CONNECT_RECEIVING_PEER_STATUSES, source.status)) return 0;

  const policy = deliveryPolicy({
    op: "insert",
    objectKind: "post",
    sourcePeerId: source.id,
    source: Option.some({
      internal: false,
      rootAppStreamId: post.appStreamId,
      authorKind: post.author.kind,
      rootAuthorKind: post.author.kind,
      registeredOriginPeerId: Option.none(),
    }),
  });

  if (policy._tag === "skip") return 0;

  const peers = yield* db.teamConnectionPeer.findMany({
    where: {
      connectionId: source.connectionId,
      id: { not: source.id },
      kind: "reintersect",
      status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
    },
    select: { id: true },
  });
  const mirrored = yield* conversationPeerIds({
    postId,
    objectId: Option.map(Option.fromNullable(post.connectReplica), ({ objectId }) => objectId),
    peerIds: Array.map(peers, ({ id }) => id),
  });
  const targets = Array.filter(peers, ({ id }) => mirrored.has(id));

  if (!Array.isNonEmptyReadonlyArray(targets)) return 0;

  const created = yield* db.connectDelivery.createMany({
    data: Array.map(targets, ({ id }) => ({
      connectionId: source.connectionId,
      sourcePeerId: source.id,
      targetPeerId: id,
      objectKind: "decision" as const,
      op: "insert" as const,
      sourceRowId: decisionId,
      sourceRootId: postId,
      externalEventId: `decision:${decisionId}`,
    })),
    skipDuplicates: true,
  });

  yield* Effect.when(Effect.forkDaemon(wakeConnectDrain), () => created.count > 0);

  return created.count;
});

export const CONNECT_DECISION_NOT_CROSSABLE_CODE = "decision_not_crossable";

const DECISION_CARD_SELECT = {
  titleText: true,
  summaryText: true,
  crossable: true,
  createdAt: true,
  postId: true,
  post: { select: { currentDecisionId: true } },
  participants: {
    where: { role: "action_owner" },
    orderBy: { rank: "asc" },
    select: {
      member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
    },
  },
} satisfies Prisma.TeamMessageBoardPostDecisionSelect;

export const decisionRationale = (text: string) =>
  pipe(
    String.split(text, /\r?\n/u),
    Array.map((line) => String.trim(line).replace(/\s+/gu, " ")),
    Array.findFirst(String.isNonEmpty),
    Option.map((line) =>
      line.length <= RATIONALE_MAX_CHARS
        ? line
        : `${line.slice(0, RATIONALE_MAX_CHARS - 1).trimEnd()}…`,
    ),
    Option.getOrElse(() => ""),
  );

const skipCard = (reason: string): Either.Either<DecisionCard, string> => Either.left(reason);

export const loadDecisionCard = Effect.fn("connect.loadDecisionCard")(function* ({
  decisionId,
  postId,
}: DecisionRef) {
  const db = yield* PrismaService;

  const decision = yield* db.teamMessageBoardPostDecision.findUnique({
    where: { id: decisionId },
    select: DECISION_CARD_SELECT,
  });

  if (decision === null || decision.postId !== postId) return skipCard("source_missing");
  if (!decision.crossable) return skipCard(CONNECT_DECISION_NOT_CROSSABLE_CODE);
  if (decision.post.currentDecisionId !== decisionId) return skipCard("decision_replaced");

  return Either.right({
    title: decision.titleText.trim(),
    rationale: decisionRationale(decision.summaryText),
    owners: Array.map(decision.participants, ({ member }) => userDisplayName(member.user)),
    resolvedAt: decision.createdAt,
  });
});

const ownersLine = (owners: ReadonlyArray<string>) =>
  Array.match(owners, {
    onEmpty: Array.empty<string>,
    onNonEmpty: (names) => [`Owners: ${Array.join(names, ", ")}`],
  });

const nonEmpty = (text: string) => Array.filter([text], String.isNonEmpty);

export const renderDecisionReplyDocument = Effect.fn("connect.renderDecisionReplyDocument")(
  (card: DecisionCard) =>
    validateTiptapDocument({
      type: "comments",
      document: documentNode([
        headingNode(3, [textNode("Decision")]),
        paragraphNode([textNode(card.title, [{ type: "bold" }])]),
        ...Array.map(nonEmpty(card.rationale), (rationale) => paragraphNode([textNode(rationale)])),
        ...Array.map(ownersLine(card.owners), (line) => paragraphNode([textNode(line)])),
      ]),
    }).pipe(
      Effect.catchTag("ParseError", () =>
        Effect.fail(new ConnectApplyRowTerminalError({ code: "invalid_decision_card" })),
      ),
    ),
);

export interface CaptureDecisionCardOptions {
  readonly connection: ApplyConnection;
  readonly peerKind: ConnectPeerKind;
  readonly decisionId: string;
  readonly targetPeerId: string;
}

export const captureDecisionCardPosted = Effect.fn("connect.captureDecisionCardPosted")(function* ({
  connection,
  peerKind,
  decisionId,
  targetPeerId,
}: CaptureDecisionCardOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const creator = yield* Effect.transposeMapOption(
    Option.fromNullable(connection.createdByMemberId),
    (id) =>
      db.member.findUnique({
        where: { id },
        select: { id: true, userId: true, organizationId: true },
      }),
  );

  yield* Effect.transposeMapOption(Option.flatMap(creator, Option.fromNullable), (member) =>
    analytics
      .forSubject({ memberId: member.id, userId: member.userId, orgId: member.organizationId })
      .capture("connect_decision_card_posted", {
        $insert_id: `connect-decision-card-posted-${decisionId}-${targetPeerId}`,
        target_connection_id: connection.id,
        peer_kind: peerKind,
      }),
  );
});
