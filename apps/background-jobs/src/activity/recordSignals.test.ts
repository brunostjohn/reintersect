import type { ActivityMemberSignal } from "@reintersect/effect/schema";
import type { ActivitySignalInput } from "./recordSignals";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { applyActivityActs } from "./applyActs";
import { interruptibleMembers, recordActivityMemberSignals } from "./recordSignals";

const SUBJECT = { kind: "conversation", id: ALL_HANDS_DISCUSSION_POST_ID } as const;

const SUBJECT_KEY = `conversation:${ALL_HANDS_DISCUSSION_POST_ID}`;

const T0 = 1_760_000_000_000;

const KEY_1 = "01JA0000000000000000000001";
const KEY_2 = "01JA0000000000000000000002";

const mention = (
  key: string,
  overrides: Partial<ActivityMemberSignal> = {},
): ActivityMemberSignal => ({
  kind: "person-mentioned-in-comment",
  memberId: BRUNO_MEMBER_ID,
  subject: SUBJECT,
  occurrenceKey: key,
  position: { streamKind: "conversation", streamId: ALL_HANDS_DISCUSSION_POST_ID, key },
  actorId: FABIA_MEMBER_ID,
  occurredAt: T0,
  readThroughKey: null,
  repliedThroughKey: null,
  readAt: null,
  repliedAt: null,
  watching: false,
  reason: "mentioned",
  tier: "needsYou",
  verb: "reply",
  target: key,
  request: { identity: `mention:${key}`, mode: "conversational" },
  ...overrides,
});

const input = (signal: ActivityMemberSignal): ActivitySignalInput => ({
  signal,
  context: {
    circleId: ALL_HANDS_TEAM_ID,
    cardId: null,
    title: "Discussion",
    titleByMachine: false,
    agentKind: null,
  },
  deleteKeys: ["post:key"],
});

const itemOf = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: { memberId_subjectKey: { memberId, subjectKey: SUBJECT_KEY } },
    }),
  );

const withDbs = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(createAllDbsLayer({ seed: true })));

describe("recordActivityMemberSignals", () => {
  it.effect(
    "writes the row with its new fields and derived legacy columns",
    () =>
      withDbs(
        Effect.gen(function* () {
          const recorded = yield* recordActivityMemberSignals([input(mention(KEY_1))]);
          const item = yield* itemOf(BRUNO_MEMBER_ID);

          expect(recorded).toEqual([
            {
              memberId: BRUNO_MEMBER_ID,
              subjectKey: SUBJECT_KEY,
              focus: {
                _tag: "stream",
                position: {
                  streamKind: "conversation",
                  streamId: ALL_HANDS_DISCUSSION_POST_ID,
                  key: KEY_1,
                },
                target: KEY_1,
              },
              revisedSummary: Option.some({ revision: 1, generationCount: 0 }),
              outcome: "applied",
              request: "open",
            },
          ]);
          expect(interruptibleMembers(recorded).pipe((map) => [...map])).toMatchObject([
            [BRUNO_MEMBER_ID, { subjectKey: SUBJECT_KEY }],
          ]);
          expect(item).toMatchObject({
            unread: true,
            hasOpenRequest: true,
            lastStreamKey: KEY_1,
            circleId: ALL_HANDS_TEAM_ID,
            title: "Discussion",
            tier: "needsYou",
            state: "new",
            reason: "mentioned",
            reasonActorId: FABIA_MEMBER_ID,
            deleteKeys: ["post:key"],
          });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "applies a replay idempotently and settles the request on a reply act",
    () =>
      withDbs(
        Effect.gen(function* () {
          yield* recordActivityMemberSignals([input(mention(KEY_1))]);
          yield* recordActivityMemberSignals([input(mention(KEY_1))]);

          const replayed = yield* itemOf(BRUNO_MEMBER_ID);

          yield* applyActivityActs([
            {
              _tag: "replied",
              memberId: BRUNO_MEMBER_ID,
              subject: SUBJECT,
              position: {
                streamKind: "conversation",
                streamId: ALL_HANDS_DISCUSSION_POST_ID,
                key: KEY_2,
              },
              at: T0 + 5,
            },
          ]);

          const answered = yield* itemOf(BRUNO_MEMBER_ID);

          expect(replayed.summaryRevision).toBe(1);
          expect(answered).toMatchObject({
            hasOpenRequest: false,
            openRequests: [],
            lastRepliedKey: KEY_2,
            tier: "worthKnowing",
            state: "new",
          });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "records an exact settlement before the row exists and admits the request settled",
    () =>
      withDbs(
        Effect.gen(function* () {
          const db = yield* PrismaService;

          yield* applyActivityActs([
            {
              _tag: "requestResolved",
              memberId: BRUNO_MEMBER_ID,
              subject: SUBJECT,
              requestIdentity: `mention:${KEY_1}`,
              at: T0,
            },
          ]);

          const recorded = yield* recordActivityMemberSignals([input(mention(KEY_1))]);
          const record = yield* db.activityRequestRecord.findUniqueOrThrow({
            where: {
              memberId_requestIdentity: {
                memberId: BRUNO_MEMBER_ID,
                requestIdentity: `mention:${KEY_1}`,
              },
            },
          });

          expect(record.kind).toBe("settled");
          expect(recorded[0]?.request).toBe("settledOnArrival");
          expect((yield* itemOf(BRUNO_MEMBER_ID)).hasOpenRequest).toBe(false);
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "folds several signals for one row in order inside one write",
    () =>
      withDbs(
        Effect.gen(function* () {
          yield* recordActivityMemberSignals([
            input(mention(KEY_1)),
            input(mention(KEY_2, { occurredAt: T0 + 1 })),
          ]);

          const item = yield* itemOf(BRUNO_MEMBER_ID);

          expect(item.lastStreamKey).toBe(KEY_2);
          expect(item.openRequests).toHaveLength(2);
        }),
      ),
    { timeout: 60_000 },
  );
});
