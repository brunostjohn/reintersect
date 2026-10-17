import type { DecisionCard } from "#connect/decisionCard";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { ensureTeamHeadMany } from "@reintersect/database/turnState";
import { userDisplayName } from "@reintersect/effect/utils";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Either, Layer } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import {
  CONNECT_DECISION_NOT_CROSSABLE_CODE,
  enqueueDecisionDeliveries,
  loadDecisionCard,
  renderDecisionReplyDocument,
} from "#connect/decisionCard";

const CONNECTION_ID = "card-connection";
const HOST_PEER_ID = "card-host-peer";
const GUEST_PEER_ID = "card-guest-peer";
const SLACK_PEER_ID = "card-slack-peer";
const GONE_PEER_ID = "card-gone-peer";
const HOST_TEAM_ID = "card-host-team";
const GUEST_TEAM_ID = "card-guest-team";
const LONE_TEAM_ID = "card-lone-team";

const CARD: DecisionCard = {
  title: "Ship the digest on Thursday",
  rationale: "The <beta> cohort & support are ready.",
  owners: ["Bruno St John", "Aaron Boodman"],
  resolvedAt: new Date("2026-09-28T12:00:00.000Z"),
};

const testLayer = CircleTimelineWriter.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.createMany({
    data: [
      {
        id: HOST_TEAM_ID,
        name: "Launch",
        emoji: "🚀",
        slug: HOST_TEAM_ID,
        orgId: REINTERSECT_ORG_ID,
      },
      {
        id: GUEST_TEAM_ID,
        name: "Launch",
        emoji: "🚀",
        slug: GUEST_TEAM_ID,
        orgId: SANDBOX_ORG_ID,
      },
      {
        id: LONE_TEAM_ID,
        name: "Solo",
        emoji: "🌱",
        slug: LONE_TEAM_ID,
        orgId: REINTERSECT_ORG_ID,
      },
    ],
  });
  yield* ensureTeamHeadMany([HOST_TEAM_ID, GUEST_TEAM_ID, LONE_TEAM_ID]);
  yield* db.teamConnection.create({
    data: {
      id: CONNECTION_ID,
      status: "active",
      hostPeerId: HOST_PEER_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      secret: { create: { linkNonce: "nonce" } },
    },
  });
  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        id: HOST_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "reintersect",
        role: "host",
        status: "active",
        teamId: HOST_TEAM_ID,
        organizationId: REINTERSECT_ORG_ID,
        displayName: "Reintersect",
      },
      {
        id: GUEST_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "reintersect",
        role: "peer",
        status: "active",
        teamId: GUEST_TEAM_ID,
        organizationId: SANDBOX_ORG_ID,
        displayName: "Sandbox",
      },
      {
        id: SLACK_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "slack",
        role: "peer",
        status: "paused",
        chatChannelId: "C123",
        displayName: "#launch",
      },
      {
        id: GONE_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "slack",
        role: "peer",
        status: "disconnected",
        chatChannelId: "C456",
        displayName: "#old",
      },
    ],
  });
});

const createPost = (teamId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const writer = yield* CircleTimelineWriter;

    return yield* db.$transaction(
      Effect.serviceOptional(PrismaTransactionClientService).pipe(
        Effect.orDie,
        Effect.flatMap((tx) =>
          writer.createConversation({
            tx,
            teamId,
            authorActorId: BRUNO_MEMBER_ID,
            title: textDocument("Launch plan"),
            content: textDocument("Shipping on Thursday."),
            createdAt: new Date("2026-09-28T10:00:00.000Z"),
          }),
        ),
      ),
    );
  });

interface CreateDecisionOptions {
  readonly postId: string;
  readonly decisionId: string;
  readonly crossable?: boolean;
}

const createDecision = ({ postId, decisionId, crossable = true }: CreateDecisionOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMessageBoardPostDecisionRun.create({
      data: { id: `${decisionId}-run`, postId, status: "published" },
    });
    yield* db.teamMessageBoardPostDecision.create({
      data: {
        id: decisionId,
        postId,
        sourceRunId: `${decisionId}-run`,
        titleText: "Ship the digest on Thursday",
        summaryText: "\n  The beta   cohort is ready.\nSupport signed off.\n",
        document: textDocument("The beta cohort is ready."),
        crossable,
        resolvedById: BRUNO_MEMBER_ID,
        participants: {
          create: [{ memberId: BRUNO_MEMBER_ID, role: "action_owner", rank: 0 }],
        },
      },
    });
    yield* db.teamMessageBoardPost.update({
      where: { id: postId },
      data: { currentDecisionId: decisionId },
    });
  });

const decisionDeliveries = Effect.flatMap(PrismaService, (db) =>
  db.connectDelivery.findMany({
    where: { objectKind: "decision", op: "insert" },
    orderBy: { targetPeerId: "asc" },
    select: {
      connectionId: true,
      sourcePeerId: true,
      targetPeerId: true,
      op: true,
      sourceRowId: true,
      sourceRootId: true,
      externalEventId: true,
      state: true,
    },
  }),
);

describe("enqueueDecisionDeliveries", () => {
  it.effect("queues one card per live Reintersect peer that carries the conversation, once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const { postId } = yield* createPost(HOST_TEAM_ID);

      yield* createDecision({ postId, decisionId: "card-decision" });

      const first = yield* enqueueDecisionDeliveries({ decisionId: "card-decision", postId });
      const second = yield* enqueueDecisionDeliveries({ decisionId: "card-decision", postId });
      const rows = yield* decisionDeliveries;
      const resolutions = yield* db.connectDelivery.findMany({
        where: { objectKind: "decision", op: "update" },
        select: { sourcePeerId: true, targetPeerId: true, sourceRowId: true },
      });
      const expected = (targetPeerId: string) => ({
        connectionId: CONNECTION_ID,
        sourcePeerId: HOST_PEER_ID,
        targetPeerId,
        op: "insert",
        sourceRowId: "card-decision",
        sourceRootId: postId,
        externalEventId: "decision:card-decision",
        state: "pending",
      });

      expect(first).toBe(1);
      expect(second).toBe(0);
      expect(rows).toEqual([expected(GUEST_PEER_ID)]);
      expect(resolutions).toEqual([
        { sourcePeerId: HOST_PEER_ID, targetPeerId: SLACK_PEER_ID, sourceRowId: postId },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("queues cards from a paused circle like its conversations", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.update({
        where: { id: HOST_PEER_ID },
        data: { status: "paused" },
      });

      const { postId } = yield* createPost(HOST_TEAM_ID);

      yield* createDecision({ postId, decisionId: "paused-decision" });

      const queued = yield* enqueueDecisionDeliveries({ decisionId: "paused-decision", postId });

      expect(queued).toBe(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("queues nothing for a decision composed outside the firewall", () =>
    Effect.gen(function* () {
      yield* setup;

      const { postId } = yield* createPost(HOST_TEAM_ID);

      yield* createDecision({ postId, decisionId: "open-decision", crossable: false });

      const queued = yield* enqueueDecisionDeliveries({ decisionId: "open-decision", postId });

      expect(queued).toBe(0);
      expect(yield* decisionDeliveries).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("queues nothing for a circle without a connection", () =>
    Effect.gen(function* () {
      yield* setup;

      const { postId } = yield* createPost(LONE_TEAM_ID);

      yield* createDecision({ postId, decisionId: "lone-decision" });

      const queued = yield* enqueueDecisionDeliveries({ decisionId: "lone-decision", postId });

      expect(queued).toBe(0);
      expect(yield* decisionDeliveries).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("loadDecisionCard", () => {
  it.effect("reads the current decision into a one-line card", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const { postId } = yield* createPost(HOST_TEAM_ID);

      yield* createDecision({ postId, decisionId: "card-decision" });

      const bruno = yield* db.member.findUniqueOrThrow({
        where: { id: BRUNO_MEMBER_ID },
        select: { user: { select: { name: true, firstName: true, lastName: true } } },
      });
      const card = yield* loadDecisionCard({ decisionId: "card-decision", postId });

      expect(Either.getOrThrow(card)).toMatchObject({
        title: "Ship the digest on Thursday",
        rationale: "The beta cohort is ready.",
        owners: [userDisplayName(bruno.user)],
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a decision composed outside the firewall", () =>
    Effect.gen(function* () {
      yield* setup;

      const { postId } = yield* createPost(HOST_TEAM_ID);

      yield* createDecision({ postId, decisionId: "open-decision", crossable: false });

      const card = yield* loadDecisionCard({ decisionId: "open-decision", postId });

      expect(card).toEqual(Either.left(CONNECT_DECISION_NOT_CROSSABLE_CODE));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a decision that a newer one replaced", () =>
    Effect.gen(function* () {
      yield* setup;

      const { postId } = yield* createPost(HOST_TEAM_ID);

      yield* createDecision({ postId, decisionId: "old-decision" });
      yield* createDecision({ postId, decisionId: "new-decision" });

      const card = yield* loadDecisionCard({ decisionId: "old-decision", postId });

      expect(card).toEqual(Either.left("decision_replaced"));
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("renderDecisionReplyDocument", () => {
  it.effect("builds a valid reply document that never links to the viewer", () =>
    Effect.gen(function* () {
      const document = yield* renderDecisionReplyDocument(CARD);

      expect(document).toEqual({
        type: "doc",
        content: [
          { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Decision" }] },
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Ship the digest on Thursday", marks: [{ type: "bold" }] },
            ],
          },
          {
            type: "paragraph",
            content: [{ type: "text", text: "The <beta> cohort & support are ready." }],
          },
          {
            type: "paragraph",
            content: [{ type: "text", text: "Owners: Bruno St John, Aaron Boodman" }],
          },
        ],
      });
      expect(JSON.stringify(document)).not.toMatch(/https?:/u);
    }),
  );

  it.effect("fails the row, not the worker, when the card cannot form a document", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(renderDecisionReplyDocument({ ...CARD, title: "" }));

      expect(failure).toMatchObject({
        _tag: "ConnectApplyRowTerminalError",
        code: "invalid_decision_card",
      });
    }),
  );
});
