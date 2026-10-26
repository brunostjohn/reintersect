import { describe, expect, it } from "@effect/vitest";
import { AUSTIN_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { RedisTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Record, Schema } from "effect";
import { SEED_COUNTERPART_IDS } from "./counterpartPromise";
import { seedAustinActivity } from "./examples";
import { SEED_ACTIVITY_IDS } from "./fixtures";
import { SEED_SYSTEM_IDS } from "./systemSources";

interface Expected {
  readonly subjectKind: string;
  readonly reason: string;
  readonly requestFamily: string | null;
  readonly byPerson: boolean;
}

const BUILDERS: ReadonlyArray<Expected> = [
  { subjectKind: "agentChat", reason: "agentApproval", requestFamily: "approval", byPerson: false },
  { subjectKind: "agentChat", reason: "agentDone", requestFamily: null, byPerson: false },
  {
    subjectKind: "appPublishRequest",
    reason: "appPublishRequested",
    requestFamily: "appPublish",
    byPerson: true,
  },
  { subjectKind: "call", reason: "callSoon", requestFamily: "call", byPerson: false },
  { subjectKind: "circle", reason: "addedToCircle", requestFamily: null, byPerson: true },
  { subjectKind: "conversation", reason: "mentioned", requestFamily: "mention", byPerson: true },
  { subjectKind: "dm", reason: "direct", requestFamily: "dm", byPerson: true },
  { subjectKind: "dm", reason: "callMissed", requestFamily: "call", byPerson: true },
  { subjectKind: "moveRequest", reason: "moveRequested", requestFamily: "move", byPerson: true },
  { subjectKind: "promise", reason: "promiseDue", requestFamily: "promise", byPerson: false },
  { subjectKind: "promise", reason: "promiseTheirs", requestFamily: "memory", byPerson: false },
  {
    subjectKind: "integration",
    reason: "integrationLost",
    requestFamily: "integration",
    byPerson: false,
  },
  { subjectKind: "appStream", reason: "appActivity", requestFamily: null, byPerson: false },
];

describe("signal builders through the seeded examples", () => {
  it.live(
    "give each family its subject, reason, request identity and, when a person caused it, actor",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAustinActivity();

        const rows = yield* db.activityItem.findMany({
          where: { memberId: AUSTIN_MEMBER_ID },
          select: { subjectKind: true, reason: true, openRequests: true, reasonActorId: true },
        });
        const seen = Array.map(
          rows,
          ({ subjectKind, reason, openRequests, reasonActorId }): Expected => ({
            subjectKind,
            reason,
            byPerson: reasonActorId !== null,
            requestFamily: Option.getOrNull(
              Option.map(
                Array.head(openRequests as ReadonlyArray<{ readonly identity: string }>),
                ({ identity }) => identity.slice(0, identity.indexOf(":")),
              ),
            ),
          }),
        );

        expect(seen).toEqual(expect.arrayContaining([...BUILDERS]));
      }).pipe(Effect.provide(Layer.merge(createAllDbsLayer({ seed: true }), RedisTestLayer))),
    { timeout: 120_000 },
  );

  it.live(
    "seeds the source rows each pane reads, the same on a second run",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const sources = Effect.all({
          move: db.dmMoveRequest.findUniqueOrThrow({
            where: { id: SEED_ACTIVITY_IDS.moveRequest },
            select: { messageIds: true, preview: true },
          }),
          moveSystem: db.memberChatMessage.findMany({
            where: { kind: "system", fromMemberId: FABIA_MEMBER_ID, toMemberId: AUSTIN_MEMBER_ID },
            select: { systemData: true },
          }),
          promise: db.memberPromise.findUniqueOrThrow({
            where: { id: SEED_ACTIVITY_IDS.promise },
            select: { dmMessageId: true, sourceKey: true },
          }),
          missedCallMessages: db.memberChatMessage.count({
            where: { callId: SEED_ACTIVITY_IDS.missedCall, kind: "call" },
          }),
          attendees: db.callParticipant.count({
            where: { callId: SEED_ACTIVITY_IDS.scheduledCall },
          }),
          invites: db.callInvite.count({ where: { callId: SEED_ACTIVITY_IDS.scheduledCall } }),
          circleMembers: db.activityItem
            .findFirstOrThrow({
              where: { memberId: AUSTIN_MEMBER_ID, subjectKind: "circle" },
              select: { subjectId: true, reasonActorId: true },
            })
            .pipe(
              Effect.flatMap(({ subjectId, reasonActorId }) =>
                Effect.map(
                  db.teamMember.findMany({
                    where: { teamId: subjectId, disabled: false },
                    select: { memberId: true },
                    orderBy: { memberId: "asc" },
                  }),
                  (members) => ({
                    reasonActorId,
                    members: members.map(({ memberId }) => memberId),
                  }),
                ),
              ),
            ),
          version: db.appVersion.findUniqueOrThrow({
            where: { id: SEED_ACTIVITY_IDS.appVersion },
            select: { manifest: true },
          }),
        });

        yield* seedAustinActivity();
        const first = yield* sources;
        yield* seedAustinActivity();

        expect(yield* sources).toStrictEqual(first);
        expect(first.move.messageIds).toHaveLength(5);
        expect(first.move.preview).toHaveLength(5);
        expect(first.moveSystem).toContainEqual({
          systemData: expect.objectContaining({ type: "moveRequest", messageCount: 5 }),
        });
        expect(first.promise.sourceKey).toBe(`dm:${first.promise.dmMessageId}:0`);
        expect(first).toMatchObject({ missedCallMessages: 1, attendees: 2, invites: 1 });
        expect(first.circleMembers.reasonActorId).toBe(FABIA_MEMBER_ID);
        expect(first.circleMembers.members).toEqual(
          expect.arrayContaining([AUSTIN_MEMBER_ID, FABIA_MEMBER_ID]),
        );
        expect(first.version.manifest).toMatchObject({
          scopes: ["conversations:read", "replies:write"],
        });
      }).pipe(Effect.provide(Layer.merge(createAllDbsLayer({ seed: true }), RedisTestLayer))),
    { timeout: 120_000 },
  );

  it.live(
    "gives every seeded domain row an ID the cuid2-checked mutators accept",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAustinActivity();

        const dmMessages = yield* db.memberChatMessage.findMany({
          where: {
            OR: [
              { callId: SEED_ACTIVITY_IDS.missedCall },
              { systemData: { path: ["moveRequestId"], equals: SEED_ACTIVITY_IDS.moveRequest } },
            ],
          },
          select: { id: true },
        });
        const move = yield* db.dmMoveRequest.findUniqueOrThrow({
          where: { id: SEED_ACTIVITY_IDS.moveRequest },
          select: { messageIds: true },
        });
        const promise = yield* db.memberPromise.findUniqueOrThrow({
          where: { id: SEED_ACTIVITY_IDS.promise },
          select: { dmMessageId: true },
        });
        const attendees = yield* db.callParticipant.findMany({
          where: { callId: SEED_ACTIVITY_IDS.scheduledCall },
          select: { id: true },
        });
        const circle = yield* db.activityItem.findFirstOrThrow({
          where: { memberId: AUSTIN_MEMBER_ID, subjectKind: "circle", reason: "addedToCircle" },
          select: { subjectId: true },
        });
        const adder = yield* db.teamMember.findUniqueOrThrow({
          where: { teamId_memberId: { teamId: circle.subjectId, memberId: FABIA_MEMBER_ID } },
          select: { id: true },
        });

        const ids = [
          ...Record.values(SEED_ACTIVITY_IDS),
          ...Record.values(SEED_SYSTEM_IDS),
          ...Record.values(SEED_COUNTERPART_IDS),
          ...move.messageIds,
          promise.dmMessageId,
          ...Array.map([...dmMessages, ...attendees, adder], ({ id }) => id),
        ];

        expect(dmMessages).toHaveLength(2);
        expect(Array.filter(ids, (id) => !Schema.is(Cuid2Schema)(id))).toEqual([]);
      }).pipe(Effect.provide(Layer.merge(createAllDbsLayer({ seed: true }), RedisTestLayer))),
    { timeout: 120_000 },
  );
});
