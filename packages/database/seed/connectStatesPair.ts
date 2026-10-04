import type { Prisma, TeamConnectionStatus } from "@reintersect/database/generatedClient";
import type {
  ConnectSeedContext,
  PairAuthor,
  PairCarry,
  PairContent,
  PairConversation,
  PairSide,
  PeerLifecycle,
  SeedCircleMember,
  SeedDelivery,
} from "./types";
import { Array, Option, pipe } from "effect";
import {
  createConnection,
  createConnectRows,
  createExternalCircle,
  HOST_WORKSPACE_NAME,
  hostPeer,
  INVITE_TTL_DAYS,
  later,
  objectIdFor,
  PEER_WORKSPACE_NAME,
  SEED_PREFIX,
} from "./connectStatesKit";
import { writeCircleTimeline } from "./connectStatesTimeline";
import { AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, REINTERSECT_ORG_ID, SANDBOX_ORG_ID } from "./ids";

interface CarriedRow {
  readonly key: string;
  readonly author: PairAuthor;
  readonly at: Date;
  readonly carry?: PairCarry;
  readonly internal?: boolean;
}

interface Placed<A> {
  readonly side: PairSide;
  readonly row: A;
}

interface RowDeliveryOptions {
  readonly row: CarriedRow;
  readonly objectKind: "post" | "reply";
  readonly sourceRootId: string;
}

const SIDES: ReadonlyArray<PairSide> = ["host", "peer"];

const otherSide = (side: PairSide): PairSide => (side === "host" ? "peer" : "host");

const rowIdFor = (key: string, copy: boolean) =>
  copy ? `${SEED_PREFIX}${key}-copy` : `${SEED_PREFIX}${key}`;

const crosses = ({ carry = "insert", internal = false }: CarriedRow) =>
  !internal && (carry === "insert" || carry === "backfill");

const sidesFor = (row: CarriedRow) => (crosses(row) ? SIDES : [row.author.side]);

const onSide = <A>(placed: ReadonlyArray<Placed<A>>, side: PairSide) =>
  Array.filterMap(placed, (entry) =>
    entry.side === side ? Option.some(entry.row) : Option.none(),
  );

const pairContentFor = (content: PairContent) => {
  const party = (side: PairSide) => (side === "host" ? content.host : content.peer);
  const hasCircle = (side: PairSide) => party(side).teamId !== null;
  const rowOnCircle = (side: PairSide, id: string) => (hasCircle(side) ? id : null);
  const carriedAt = (row: CarriedRow) => (row.carry === "backfill" ? content.joinedAt : row.at);
  const externalActorId = ({ side, key }: PairAuthor) =>
    `${SEED_PREFIX}actor-${content.key}-${side}-${key}`;
  const authorOn = (side: PairSide, author: PairAuthor) =>
    side === author.side ? author.actorId : externalActorId(author);

  const rowDelivery = ({
    row,
    objectKind,
    sourceRootId,
  }: RowDeliveryOptions): ReadonlyArray<SeedDelivery> => {
    const carry = row.carry ?? "insert";
    const origin = row.author.side;
    const delivery = {
      sourcePeerId: party(origin).peerId,
      targetPeerId: party(otherSide(origin)).peerId,
      objectKind,
      op: carry === "backfill" ? "backfill" : "insert",
      sourceRowId: rowIdFor(row.key, false),
      sourceRootId,
      createdAt: carriedAt(row),
    } satisfies SeedDelivery;

    if (carry === "local") return [];
    if (row.internal === true) {
      return [{ ...delivery, state: "skipped", lastErrorCode: "internal" }];
    }
    if (carry === "cancelled") {
      return [{ ...delivery, state: "cancelled", finishedAt: content.cancelledAt }];
    }

    return [delivery];
  };

  const conversationRows = (conversation: PairConversation) => {
    const origin = conversation.author.side;
    const replies = conversation.replies ?? [];
    const postObjectId = objectIdFor(conversation.key);
    const postIdOn = (side: PairSide) => rowIdFor(conversation.key, side !== origin);
    const replyIdOn = (side: PairSide, key: string) =>
      pipe(
        Array.findFirst(replies, (reply) => reply.key === key),
        Option.map((reply) => rowIdFor(key, side !== reply.author.side)),
        Option.getOrThrowWith(() => new Error(`Connect seed reply ${key} is missing`)),
      );

    const posts = Array.map(sidesFor(conversation), (side) => ({
      side,
      row: {
        id: postIdOn(side),
        authorId: authorOn(side, conversation.author),
        title: conversation.title,
        body: conversation.body,
        createdAt: conversation.at,
      },
    }));
    const replyRows = Array.flatMap(replies, (reply) =>
      Array.map(sidesFor(reply), (side) => ({
        side,
        row: {
          id: rowIdFor(reply.key, side !== reply.author.side),
          postId: postIdOn(side),
          authorId: authorOn(side, reply.author),
          text: reply.text,
          createdAt: reply.at,
          repliesToId: reply.repliesTo === undefined ? undefined : replyIdOn(side, reply.repliesTo),
          internal: reply.internal,
        },
      })),
    );
    const postObject = {
      id: postObjectId,
      kind: "post" as const,
      originPeerId: party(origin).peerId,
      originRowId: postIdOn(origin),
      createdAt: carriedAt(conversation),
      replicas: Array.map(SIDES, (side) => ({
        peerId: party(side).peerId,
        postId: rowOnCircle(side, postIdOn(side)),
      })),
    };
    const replyObjects = Array.map(Array.filter(replies, crosses), (reply) => ({
      id: objectIdFor(reply.key),
      kind: "reply" as const,
      originPeerId: party(reply.author.side).peerId,
      originRowId: rowIdFor(reply.key, false),
      rootObjectId: postObjectId,
      parentObjectId: objectIdFor(reply.repliesTo ?? conversation.key),
      createdAt: carriedAt(reply),
      replicas: Array.map(SIDES, (side) => ({
        peerId: party(side).peerId,
        commentId: rowOnCircle(side, rowIdFor(reply.key, side !== reply.author.side)),
      })),
    }));

    return {
      posts,
      replies: replyRows,
      objects: crosses(conversation) ? [postObject, ...replyObjects] : replyObjects,
      deliveries: [
        ...rowDelivery({ row: conversation, objectKind: "post", sourceRootId: postIdOn(origin) }),
        ...Array.flatMap(replies, (reply) =>
          rowDelivery({
            row: reply,
            objectKind: "reply",
            sourceRootId: postIdOn(reply.author.side),
          }),
        ),
      ],
    };
  };

  const rows = Array.map(content.conversations, conversationRows);
  const carried = Array.flatMap(content.conversations, (conversation) => [
    conversation,
    ...(conversation.replies ?? []),
  ]);
  const mirroredAuthors = Array.dedupeWith(
    Array.filter(carried, (row) => crosses(row) && hasCircle(otherSide(row.author.side))),
    (first, second) => first.author === second.author,
  );
  const actors = Array.map(
    mirroredAuthors,
    ({ author, at }) =>
      ({
        id: externalActorId(author),
        kind: "external",
        sourcePeerId: party(author.side).peerId,
        externalUserId: author.actorId,
        displayName: author.name,
        externalWorkspaceName: party(author.side).workspaceName,
        profileRefreshedAt: at,
        createdAt: at,
      }) satisfies Prisma.ActorCreateManyInput,
  );

  return {
    actors,
    timelines: Array.filterMap(SIDES, (side) =>
      Option.map(Option.fromNullable(party(side).teamId), (teamId) => ({
        teamId,
        posts: onSide(
          Array.flatMap(rows, ({ posts }) => posts),
          side,
        ),
        replies: onSide(
          Array.flatMap(rows, ({ replies }) => replies),
          side,
        ),
      })),
    ),
    objects: Array.flatMap(rows, ({ objects }) => objects),
    deliveries: Array.flatMap(rows, ({ deliveries }) => deliveries),
  };
};

export const pairAuthors = ({ sandboxFabiaMemberId }: ConnectSeedContext) =>
  ({
    bruno: { side: "host", key: "bruno", actorId: BRUNO_MEMBER_ID, name: "Bruno St John" },
    austin: { side: "host", key: "austin", actorId: AUSTIN_MEMBER_ID, name: "Austin Powers" },
    fabia: { side: "peer", key: "fabia", actorId: sandboxFabiaMemberId, name: "Fabia Becaus" },
  }) satisfies Record<string, PairAuthor>;

export const BRUNO_OWNER = { memberId: BRUNO_MEMBER_ID, role: "owner" } satisfies SeedCircleMember;

export const AUSTIN_MEMBER = {
  memberId: AUSTIN_MEMBER_ID,
  role: "member",
} satisfies SeedCircleMember;

interface PairStateOptions {
  readonly key: string;
  readonly title: string;
  readonly name: string;
  readonly slug: string;
  readonly emoji: string;
  readonly createdAt: Date;
  readonly connectedAt: Date;
  readonly joinedAt: Date;
  readonly peerCircle: boolean;
  readonly hostMembers: ReadonlyArray<SeedCircleMember>;
  readonly connectionStatus?: TeamConnectionStatus;
  readonly revokedAt?: Date;
  readonly cancelledAt?: Date;
  readonly hostPeer?: PeerLifecycle;
  readonly joinedPeer?: PeerLifecycle;
  readonly conversations: ReadonlyArray<PairConversation>;
}

export const seedReintersectPair = async (
  { tx, sandboxBrunoMemberId, sandboxFabiaMemberId }: ConnectSeedContext,
  options: PairStateOptions,
) => {
  const hostTeamId = `seedcx-team-${options.key}`;
  const peerTeamId = options.peerCircle ? `seedcx-team-${options.key}-sandbox` : null;
  const connectionId = `seedcx-conn-${options.key}`;
  const hostPeerId = `seedcx-peer-${options.key}-host`;
  const peerId = `seedcx-peer-${options.key}-sandbox`;
  const linkNonce = `seedcx-nonce-${options.key}`;
  const circle = { name: options.name, slug: options.slug, emoji: options.emoji };
  const invites = [
    {
      token: `seedcx-invite-${options.key}`,
      createdAt: options.connectedAt,
      expiresAt: later(options.connectedAt, { days: INVITE_TTL_DAYS }),
      consumedAt: options.joinedAt,
      consumedByPeerId: peerId,
    },
  ];

  await createExternalCircle(tx, {
    ...circle,
    id: hostTeamId,
    orgId: REINTERSECT_ORG_ID,
    visibility: "private",
    createdAt: options.createdAt,
    members: options.hostMembers,
  });

  if (peerTeamId !== null) {
    await createExternalCircle(tx, {
      ...circle,
      id: peerTeamId,
      orgId: SANDBOX_ORG_ID,
      visibility: "private",
      createdAt: options.joinedAt,
      members: [
        { memberId: sandboxBrunoMemberId, role: "owner" },
        { memberId: sandboxFabiaMemberId, role: "member" },
      ],
    });
  }

  await createConnection(tx, {
    id: connectionId,
    status: options.connectionStatus ?? "active",
    createdAt: options.connectedAt,
    revokedAt: options.revokedAt,
    hostPeerId,
    linkNonce,
    invites,
    peers: [
      {
        ...hostPeer({ id: hostPeerId, teamId: hostTeamId, joinedAt: options.connectedAt }),
        ...options.hostPeer,
      },
      {
        id: peerId,
        kind: "reintersect",
        role: "peer",
        status: "active",
        teamId: peerTeamId,
        organizationId: SANDBOX_ORG_ID,
        displayName: PEER_WORKSPACE_NAME,
        joinedAt: options.joinedAt,
        createdAt: options.joinedAt,
        updatedAt: options.joinedAt,
        ...options.joinedPeer,
      },
    ],
  });

  const { actors, timelines, objects, deliveries } = pairContentFor({
    key: options.key,
    joinedAt: options.joinedAt,
    cancelledAt: options.cancelledAt,
    host: { peerId: hostPeerId, teamId: hostTeamId, workspaceName: HOST_WORKSPACE_NAME },
    peer: { peerId, teamId: peerTeamId, workspaceName: PEER_WORKSPACE_NAME },
    conversations: options.conversations,
  });

  await tx.actor.createMany({ data: actors });

  for (const timeline of timelines) {
    await writeCircleTimeline(tx, timeline);
  }

  await createConnectRows(tx, { connectionId, objects, deliveries });

  return {
    title: options.title,
    name: options.name,
    slug: options.slug,
    sandboxSlug: peerTeamId === null ? undefined : options.slug,
    connection: { connectionId, linkNonce, invites },
  };
};
