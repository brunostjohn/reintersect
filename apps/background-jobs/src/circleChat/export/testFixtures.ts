import type { ExportCursor, ExportFeed, ExportScope } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option } from "effect";
import { cursorOf } from "./cursor.ts";
import { feedPageRows } from "./feeds.ts";
import { START_CURSOR, ulidAt } from "./layout.ts";

export const EXPORT_DAY = "2026-10-08";

export const EXPORT_NOW_MS = Date.parse("2026-10-10T06:30:00.000Z");

export const DAY_NOON = new Date(`${EXPORT_DAY}T12:00:00.000Z`);

export const DAY_BEFORE = new Date("2026-10-07T12:00:00.000Z");

export const EXPORT_SECRET = "test-export-secret";

export const EXPORT_SETTLE_BEFORE = "2026-10-10T06:00:00.000Z";

export const exportScopeFor = (overrides: Partial<ExportScope> = {}) => ({
  organizationId: REINTERSECT_ORG_ID,
  optOuts: [],
  ...overrides,
});

const TEST_PAGE_ROWS = 1000;

export const pageRequest = (
  overrides: Partial<ExportScope> = {},
  cursor: ExportCursor = START_CURSOR,
) => ({
  scope: exportScopeFor(overrides),
  cursor,
  settleBefore: EXPORT_SETTLE_BEFORE,
  settleKey: ulidAt(Date.parse(EXPORT_SETTLE_BEFORE)),
  limit: TEST_PAGE_ROWS,
});

interface PagedIds {
  readonly cursor: ExportCursor;
  readonly ids: ReadonlyArray<string>;
  readonly done: boolean;
}

export const pageIds = (feed: ExportFeed, overrides: Partial<ExportScope> = {}) =>
  Effect.iterate(
    { cursor: START_CURSOR, ids: Array.empty<string>(), done: false },
    {
      while: (paged: PagedIds) => !paged.done,
      body: ({ cursor, ids }) =>
        feedPageRows(feed, pageRequest(overrides, cursor)).pipe(
          Effect.map((rows) => ({
            cursor: Option.match(Array.last(rows), { onNone: () => cursor, onSome: cursorOf }),
            ids: Array.appendAll(
              ids,
              Array.map(rows, ({ id }) => id),
            ),
            done: rows.length < TEST_PAGE_ROWS,
          })),
        ),
    },
  ).pipe(Effect.map(({ ids }) => ids));

export const emptyFeedContext = {
  secret: EXPORT_SECRET,
  people: {
    organizationId: REINTERSECT_ORG_ID,
    memberIds: [],
    memberOfActor: new Map<string, string>(),
    names: [],
  },
  gone: new Set<string>(),
};

interface ChatMessageOptions {
  readonly id: string;
  readonly teamId: string;
  readonly text: string;
  readonly authorId?: string;
  readonly createdAt?: Date;
  readonly inStream?: boolean;
}

export const chatMessage = Effect.fn("test.export.chatMessage")(function* ({
  id,
  teamId,
  text,
  authorId = BRUNO_MEMBER_ID,
  createdAt = DAY_NOON,
  inStream = true,
}: ChatMessageOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: { id, teamId, authorId, createdAt, filing: "pending", content: textDocument(text) },
  });
  yield* Effect.when(
    db.circleStreamEntry.create({
      data: { id: createUlid(createdAt.getTime()), teamId, kind: "message", messageId: id },
    }),
    () => inStream,
  );
});

const circle = Effect.fn("test.export.circle")(function* (orgId: string, slug: string) {
  const db = yield* PrismaService;

  return yield* db.team.create({
    data: {
      id: createId(),
      name: slug,
      slug,
      emoji: "💬",
      orgId,
      head: { create: { createdAt: new Date() } },
    },
    select: { id: true },
  });
});

const slackConnectedCircle = Effect.gen(function* () {
  const db = yield* PrismaService;

  const team = yield* circle(REINTERSECT_ORG_ID, "slack-connected");
  const connection = yield* db.teamConnection.create({ data: {}, select: { id: true } });
  const own = yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "host",
      teamId: team.id,
      displayName: "Slack connected",
    },
    select: { id: true },
  });
  const slack = yield* db.teamConnectionPeer.create({
    data: { connectionId: connection.id, kind: "slack", role: "peer", displayName: "#eng" },
    select: { id: true },
  });

  return { teamId: team.id, connectionId: connection.id, ownPeerId: own.id, slackPeerId: slack.id };
});

const reintersectConnectedCircle = Effect.gen(function* () {
  const db = yield* PrismaService;

  const team = yield* circle(REINTERSECT_ORG_ID, "acme-connected");
  const connection = yield* db.teamConnection.create({ data: {}, select: { id: true } });
  const own = yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "host",
      status: "active",
      teamId: team.id,
      displayName: "Acme connected",
    },
    select: { id: true },
  });
  const partner = yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "peer",
      status: "active",
      organizationId: SANDBOX_ORG_ID,
      displayName: "Acme",
    },
    select: { id: true },
  });

  return {
    teamId: team.id,
    connectionId: connection.id,
    ownPeerId: own.id,
    partnerPeerId: partner.id,
  };
});

const discordImportedCircle = Effect.gen(function* () {
  const db = yield* PrismaService;

  const team = yield* circle(REINTERSECT_ORG_ID, "discord-imported");
  const chatImport = yield* db.chatImport.create({
    data: { organizationId: REINTERSECT_ORG_ID, provider: "discord", source: "oauth" },
    select: { id: true },
  });

  yield* db.chatArchiveMessage.create({
    data: {
      id: createId(),
      organizationId: REINTERSECT_ORG_ID,
      importId: chatImport.id,
      provider: "discord",
      teamId: team.id,
      sourceChannelId: "channel-1",
      sourceChannelName: "general",
      sourceMessageId: "source-1",
      kind: "message",
      plainText: "imported",
      createdAt: DAY_BEFORE,
    },
  });

  return team.id;
});

export const seedExportFixtures = Effect.gen(function* () {
  const db = yield* PrismaService;

  const slack = yield* slackConnectedCircle;
  const acme = yield* reintersectConnectedCircle;
  const acmeTeamId = acme.teamId;
  const discordTeamId = yield* discordImportedCircle;
  const otherOrg = yield* circle(SANDBOX_ORG_ID, "other-workspace");
  const slackActor = yield* db.actor.create({
    data: {
      kind: "external",
      displayName: "Slack Sam",
      externalUserId: "U-SLACK-SAM",
      sourcePeerId: slack.slackPeerId,
    },
    select: { id: true },
  });
  const partnerActor = yield* db.actor.create({
    data: {
      kind: "external",
      displayName: "Acme Ada",
      externalUserId: "acme-member-ada",
      sourcePeerId: acme.partnerPeerId,
    },
    select: { id: true },
  });
  const ids = {
    native: createId(),
    slackCircle: createId(),
    acmeCircle: createId(),
    discordCircle: createId(),
    slackAuthor: createId(),
    slackReplica: createId(),
    partnerAuthor: createId(),
    partnerReplica: createId(),
    tombstoned: createId(),
    otherOrg: createId(),
    dayBefore: createId(),
    outsideStream: createId(),
  };

  yield* chatMessage({
    id: ids.native,
    teamId: ALL_HANDS_TEAM_ID,
    text: "Bruno, can Fabia Becaus ship it? Mail fabia@example.com",
  });
  yield* chatMessage({ id: ids.slackCircle, teamId: slack.teamId, text: "from a Slack circle" });
  yield* chatMessage({ id: ids.acmeCircle, teamId: acmeTeamId, text: "Acme's roadmap" });
  yield* chatMessage({ id: ids.discordCircle, teamId: discordTeamId, text: "imported circle" });
  yield* chatMessage({
    id: ids.slackAuthor,
    teamId: ALL_HANDS_TEAM_ID,
    text: "mirrored author",
    authorId: slackActor.id,
  });
  yield* chatMessage({ id: ids.slackReplica, teamId: ALL_HANDS_TEAM_ID, text: "mirrored reply" });
  yield* chatMessage({
    id: ids.partnerAuthor,
    teamId: ALL_HANDS_TEAM_ID,
    text: "Acme's partner author",
    authorId: partnerActor.id,
  });
  yield* chatMessage({
    id: ids.partnerReplica,
    teamId: ALL_HANDS_TEAM_ID,
    text: "Acme's mirrored message",
  });
  yield* chatMessage({ id: ids.tombstoned, teamId: ALL_HANDS_TEAM_ID, text: "deleted later" });
  yield* chatMessage({ id: ids.otherOrg, teamId: otherOrg.id, text: "another workspace" });
  yield* chatMessage({
    id: ids.dayBefore,
    teamId: ALL_HANDS_TEAM_ID,
    text: "yesterday",
    createdAt: DAY_BEFORE,
  });
  yield* chatMessage({
    id: ids.outsideStream,
    teamId: ALL_HANDS_TEAM_ID,
    text: "not a chat message",
    inStream: false,
  });

  const object = yield* db.connectObject.create({
    data: {
      connectionId: slack.connectionId,
      originPeerId: slack.slackPeerId,
      kind: "reply",
      originRowId: "slack-message-1",
    },
    select: { id: true },
  });

  yield* db.connectReplica.create({
    data: {
      objectId: object.id,
      peerId: slack.ownPeerId,
      commentId: ids.slackReplica,
      createdAt: DAY_NOON,
    },
  });

  const partnerObject = yield* db.connectObject.create({
    data: {
      connectionId: acme.connectionId,
      originPeerId: acme.partnerPeerId,
      kind: "message",
      originRowId: "acme-message-1",
    },
    select: { id: true },
  });

  yield* db.connectReplica.create({
    data: {
      objectId: partnerObject.id,
      peerId: acme.ownPeerId,
      commentId: ids.partnerReplica,
      createdAt: DAY_NOON,
    },
  });
  yield* db.structuringTombstone.createMany({
    data: [
      {
        organizationId: REINTERSECT_ORG_ID,
        teamId: ALL_HANDS_TEAM_ID,
        kind: "message",
        entityId: ids.tombstoned,
        deletedAt: DAY_NOON,
      },
      {
        organizationId: SANDBOX_ORG_ID,
        teamId: otherOrg.id,
        kind: "message",
        entityId: "deleted-elsewhere",
        deletedAt: DAY_NOON,
      },
    ],
  });

  return { ...ids, slackTeamId: slack.teamId, acmeTeamId, otherTeamId: otherOrg.id };
});

export type ExportFixtures = Effect.Effect.Success<typeof seedExportFixtures>;

interface PlacementRowOptions {
  readonly messageId: string;
  readonly teamId: string;
}

const placementRow = ({ messageId, teamId }: PlacementRowOptions) => ({
  teamId,
  messageId,
  requestKey: `request-${messageId}`,
  pass: "place",
  role: "primary" as const,
  pipeline: "frontier",
  provider: "openrouter",
  contractVersion: "1",
  candidates: [{ candidate: "new:1", candidateSource: "new", titleHint: "Ship plan for Bruno" }],
  chosen: ALL_HANDS_DISCUSSION_POST_ID,
  outcome: "applied" as const,
  source: "structurer" as const,
  actorId: FABIA_MEMBER_ID,
  createdAt: DAY_NOON,
});

export const seedStructuringLogs = Effect.fn("test.export.seedStructuringLogs")(function* (
  fixtures: ExportFixtures,
) {
  const db = yield* PrismaService;

  yield* db.placementInputSnapshot.create({
    data: {
      id: "snapshot-native",
      teamId: ALL_HANDS_TEAM_ID,
      requestKey: `request-${fixtures.native}`,
      pass: "place",
      contractVersion: "1",
      at: DAY_NOON,
      messageIds: [fixtures.native],
      input: {
        stream: [{ id: fixtures.native, authorId: BRUNO_MEMBER_ID, text: "Bruno ships it" }],
      },
      createdAt: DAY_NOON,
    },
  });
  yield* db.messagePlacementLog.createMany({
    data: [
      placementRow({ messageId: fixtures.native, teamId: ALL_HANDS_TEAM_ID }),
      placementRow({ messageId: fixtures.slackCircle, teamId: fixtures.slackTeamId }),
      placementRow({ messageId: fixtures.slackAuthor, teamId: ALL_HANDS_TEAM_ID }),
    ],
  });
  yield* db.conversationCorrection.createMany({
    data: [
      {
        id: "correction-native",
        teamId: ALL_HANDS_TEAM_ID,
        kind: "rename",
        actorId: BRUNO_MEMBER_ID,
        messageIds: [fixtures.native],
        toPostId: ALL_HANDS_DISCUSSION_POST_ID,
        fromTitle: "Launch",
        toTitle: "Launch with Fabia",
        createdAt: DAY_NOON,
      },
      {
        id: "correction-slack-author",
        teamId: ALL_HANDS_TEAM_ID,
        kind: "move",
        messageIds: [fixtures.slackAuthor],
        createdAt: DAY_NOON,
      },
      {
        id: "correction-other-org",
        teamId: fixtures.otherTeamId,
        kind: "move",
        messageIds: [fixtures.otherOrg],
        createdAt: DAY_NOON,
      },
    ],
  });
});

const conversation = Effect.fn("test.export.conversation")(function* (
  title: string,
  teamId: string = ALL_HANDS_TEAM_ID,
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.create({
    data: {
      teamId,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument(title),
      content: textDocument(title),
      fromChat: true,
    },
    select: { id: true },
  });

  yield* db.conversationCard.create({
    data: { id: post.id, teamId, titleText: `${title} with Bruno` },
  });
  yield* db.conversationStatusChange.create({
    data: {
      teamId,
      postId: post.id,
      toPhase: "agreed",
      source: "machine",
      why: "Fabia agreed with Bruno",
      waitingOnMemberIds: [FABIA_MEMBER_ID],
      evidenceAt: DAY_NOON,
      createdAt: DAY_NOON,
    },
  });
  yield* db.cardTaskLog.create({
    data: {
      teamId,
      postId: post.id,
      cardRevision: 1,
      task: "title",
      role: "primary",
      requestKey: `card-${post.id}`,
      provider: "openrouter",
      pipeline: "frontier",
      promptVersion: "1",
      contractVersion: "1",
      input: JSON.stringify({ author: "Bruno St John", authorId: BRUNO_MEMBER_ID }),
      output: JSON.stringify({ title: `${title} for Fabia` }),
      outcome: "logged",
      createdAt: DAY_NOON,
    },
  });
  yield* db.teamMessageBoardPostEvent.create({
    data: {
      id: createUlid(DAY_NOON.getTime()),
      kind: "callStarted",
      rootPostId: post.id,
      sortPath: `call-${post.id}`,
      actorMemberId: BRUNO_MEMBER_ID,
    },
  });

  return post.id;
});

export const seedConversationLogs = Effect.gen(function* () {
  const db = yield* PrismaService;

  const live = yield* conversation("Launch plan");
  const deleted = yield* conversation("Retired plan");

  yield* db.structuringTombstone.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      kind: "conversation",
      entityId: deleted,
      deletedAt: DAY_BEFORE,
    },
  });
  yield* db.conversationStatusChange.create({
    data: {
      teamId: ALL_HANDS_TEAM_ID,
      postId: null,
      conversationId: deleted,
      toPhase: "done",
      source: "machine",
      evidenceAt: DAY_NOON,
      createdAt: DAY_NOON,
    },
  });
  yield* db.cardTaskLog.create({
    data: {
      teamId: ALL_HANDS_TEAM_ID,
      postId: null,
      conversationId: deleted,
      cardRevision: 3,
      task: "line",
      role: "primary",
      requestKey: `orphaned-${deleted}`,
      provider: "openrouter",
      pipeline: "frontier",
      promptVersion: "1",
      contractVersion: "1",
      input: { line: "Retired plan" },
      outcome: "logged",
      createdAt: DAY_NOON,
    },
  });

  return { live, deleted };
});

export const seedRedactions = Effect.gen(function* () {
  const db = yield* PrismaService;

  const live = yield* conversation("Launch plan");
  const acme = yield* reintersectConnectedCircle;
  const shared = yield* conversation("Acme roadmap", acme.teamId);
  const deletedMessageId = createId();

  yield* db.cardTaskLog.create({
    data: {
      teamId: ALL_HANDS_TEAM_ID,
      postId: live,
      cardRevision: 2,
      task: "line",
      role: "primary",
      requestKey: `deleted-message-${live}`,
      provider: "openrouter",
      pipeline: "frontier",
      promptVersion: "1",
      contractVersion: "1",
      input: { messages: [{ id: deletedMessageId, text: "my salary is in the doc" }] },
      output: { line: "Bruno shared the doc" },
      outcome: "logged",
      createdAt: DAY_NOON,
    },
  });
  yield* db.conversationStatusChange.create({
    data: {
      teamId: ALL_HANDS_TEAM_ID,
      postId: live,
      toPhase: "waiting",
      source: "machine",
      why: "my salary is in the doc",
      evidenceMessageIds: [deletedMessageId],
      evidenceAt: DAY_NOON,
      createdAt: DAY_NOON,
    },
  });
  yield* db.structuringTombstone.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      kind: "message",
      entityId: deletedMessageId,
      deletedAt: new Date(DAY_NOON.getTime() + 3 * 60 * 60_000),
    },
  });

  return { live, shared, deletedMessageId };
});
