import { describe, expect, it } from "@effect/vitest";
import { COUNTERPART_FACT_TAG, normalizeEntityName } from "@reintersect/agent-memory";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { STATED_RELATION } from "#memory/callMirrorProvenance";
import { loadRoomRelationship } from "./relationshipReads";

const CALL_ID = "roomrelationshipcall";
const DANA_MEMBER_ID = "roomrelationshipdana";
const DANA_ACTOR_ID = "roomrelationshipdanaactor";
const SCOPE_KEY = `circle:${ALL_HANDS_TEAM_ID}`;
const OBSERVED_AT = new Date("2026-09-02T15:00:00.000Z");

const KEY = { callId: CALL_ID, organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID };

const seedRocicorpFigure = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.callCounterpart.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      name: "Rocicorp",
      normalizedName: normalizeEntityName("Rocicorp"),
      domain: "rocicorp.example",
      firstCallAt: OBSERVED_AT,
      lastCallAt: OBSERVED_AT,
    },
  });
  yield* db.agentMemory.create({
    data: {
      id: "roomrelationshipfigure",
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: SCOPE_KEY,
      teamId: ALL_HANDS_TEAM_ID,
      kind: "knowledge",
      tag: COUNTERPART_FACT_TAG,
      text: "Rocicorp prices seats at $18 a month.",
      contentHash: "roomrelationshipfigure",
      createdAt: OBSERVED_AT,
      entities: {
        create: {
          organizationId: REINTERSECT_ORG_ID,
          scopeKey: SCOPE_KEY,
          name: "Rocicorp",
          normalizedName: normalizeEntityName("Rocicorp"),
          type: "organisation",
        },
      },
      relations: {
        create: {
          organizationId: REINTERSECT_ORG_ID,
          scopeKey: SCOPE_KEY,
          subjectName: "Rocicorp",
          subjectNormalized: normalizeEntityName("Rocicorp"),
          relation: STATED_RELATION,
          objectName: "Seat price",
          objectNormalized: normalizeEntityName("Seat price"),
        },
      },
      provenance: {
        create: {
          sourceKind: "post",
          sourceKey: `post:${ALL_HANDS_DISCUSSION_POST_ID}`,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          observedAt: OBSERVED_AT,
        },
      },
    },
  });
});

const seedCallWithDana = (present: boolean) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.user.create({
      data: {
        id: "roomrelationshipdanauser",
        name: "Dana Lee",
        email: "dana@rocicorp.example",
        emailVerified: true,
      },
    });
    yield* db.member.create({
      data: {
        id: DANA_MEMBER_ID,
        organizationId: SANDBOX_ORG_ID,
        userId: "roomrelationshipdanauser",
        role: "member",
      },
    });
    yield* db.teamConnection.create({
      data: {
        status: "active",
        peers: {
          create: {
            id: "roomrelationshippeer",
            kind: "reintersect",
            role: "peer",
            status: "active",
            displayName: "Rocicorp",
          },
        },
      },
    });
    yield* db.actor.create({
      data: {
        id: DANA_ACTOR_ID,
        kind: "external",
        sourcePeerId: "roomrelationshippeer",
        externalUserId: DANA_MEMBER_ID,
        displayName: "Dana Lee",
        externalWorkspaceName: "Rocicorp",
      },
    });
    yield* db.call.create({
      data: {
        id: CALL_ID,
        organizationId: REINTERSECT_ORG_ID,
        teamId: ALL_HANDS_TEAM_ID,
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        createdById: BRUNO_MEMBER_ID,
        status: "live",
        title: "Pricing with Rocicorp",
        shareToken: `${CALL_ID}-share`,
        roomName: `call_${CALL_ID}`,
        startedAt: new Date("2026-09-29T14:00:00.000Z"),
        participants: {
          create: [
            {
              kind: "member",
              identity: `member:${BRUNO_MEMBER_ID}`,
              memberId: BRUNO_MEMBER_ID,
              present: true,
            },
            {
              kind: "external",
              identity: `external:${DANA_ACTOR_ID}`,
              actorId: DANA_ACTOR_ID,
              guestName: "Dana Lee",
              present,
            },
          ],
        },
      },
    });
  });

const figureIds = Effect.map(loadRoomRelationship(KEY), ({ figures }) =>
  Array.map(figures, ({ memoryId }) => memoryId),
);

describe("loadRoomRelationship", () => {
  it.effect(
    "matches a person from a connected workspace by their email, like a guest",
    () =>
      Effect.gen(function* () {
        yield* seedRocicorpFigure;
        yield* seedCallWithDana(true);

        expect(yield* figureIds).toStrictEqual(["roomrelationshipfigure"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "stays quiet once that person has left the room",
    () =>
      Effect.gen(function* () {
        yield* seedRocicorpFigure;
        yield* seedCallWithDana(false);

        expect(yield* figureIds).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
