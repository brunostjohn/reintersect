import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { WebPushTestLayer } from "@reintersect/effect/test";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import { ProcessPollClosures } from "./processPollClosures";

const publish = vi.fn();
const services = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  WebPushTestLayer,
  Layer.succeed(RedisClientService, {
    getConnection: { pipeline: () => ({ publish, exec: () => Promise.resolve([]) }) },
  } as never),
);

const pollId = "closure-integration-poll";

const READ_ONLY = Exit.fail(new ConnectCircleReadOnlyError());

const disconnectedPeer = {
  kind: "reintersect",
  role: "peer",
  status: "disconnected",
  statusReason: "disconnected_by_host",
  teamId: ALL_HANDS_TEAM_ID,
  displayName: "Acme",
} as const;

const stayedOnChatCopy = {
  ...disconnectedPeer,
  statusReason: "stayed_on_chat",
} as const;

const copyOfGoneHost = [
  { ...disconnectedPeer, status: "active", statusReason: null },
  {
    kind: "reintersect",
    role: "host",
    status: "gone",
    statusReason: "circle_deleted",
    displayName: "Rocicorp",
  },
] as const;

describe("poll closure persistence", () => {
  it.effect(
    "closes deadlines once, respects current access and mutes, and ignores reopened work",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.update({
          where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID } },
          data: { notificationsMutedAt: new Date(0), notificationsMutedUntil: null },
        });
        yield* db.poll.create({
          data: {
            id: pollId,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            createdByMemberId: BRUNO_MEMBER_ID,
            question: "When should we ship?",
            closesAt: new Date(-1),
            options: {
              create: [
                { id: "closure-monday", label: "Monday", position: 0 },
                { id: "closure-tuesday", label: "Tuesday", position: 1 },
              ],
            },
            votes: {
              create: [
                { id: "closure-austin", memberId: AUSTIN_MEMBER_ID, optionId: "closure-monday" },
                { id: "closure-fabia", memberId: FABIA_MEMBER_ID, optionId: "closure-tuesday" },
              ],
            },
          },
        });

        yield* ProcessPollClosures.run({}, Option.none());
        const closed = yield* db.poll.findUniqueOrThrow({ where: { id: pollId } });
        expect(closed).toMatchObject({
          closedAt: new Date(0),
          closedByMemberId: null,
          closureVersion: 1,
          notifiedClosureVersion: 1,
        });
        const first = yield* db.notification.findMany({
          where: { deleteKeys: { has: `poll::${pollId}` } },
          orderBy: { memberId: "asc" },
        });
        expect(first.map(({ memberId }) => memberId)).toEqual(
          [AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID].sort(),
        );
        expect(first.every(({ notificationType }) => notificationType === "poll-closed")).toBe(
          true,
        );

        yield* db.poll.update({ where: { id: pollId }, data: { notifiedClosureVersion: 0 } });
        yield* ProcessPollClosures.run({ pollId }, Option.none());
        expect(
          yield* db.notification.count({ where: { deleteKeys: { has: `poll::${pollId}` } } }),
        ).toBe(2);

        yield* db.poll.update({
          where: { id: pollId },
          data: { closedAt: null, closesAt: null, closedByMemberId: null },
        });
        yield* ProcessPollClosures.run({ pollId }, Option.none());
        expect((yield* db.poll.findUniqueOrThrow({ where: { id: pollId } })).closedAt).toBeNull();
        expect(
          yield* db.notification.count({ where: { deleteKeys: { has: `poll::${pollId}` } } }),
        ).toBe(2);

        yield* db.poll.update({
          where: { id: pollId },
          data: { closedAt: new Date(0), closedByMemberId: BRUNO_MEMBER_ID, closureVersion: 2 },
        });
        yield* ProcessPollClosures.run({ pollId }, Option.none());
        const second = yield* db.notification.findMany({
          where: { deleteKeys: { has: `poll::${pollId}` } },
        });
        expect(second).toHaveLength(3);
        expect(second.filter(({ memberId }) => memberId === AUSTIN_MEMBER_ID)).toHaveLength(2);
        expect(second.filter(({ memberId }) => memberId === BRUNO_MEMBER_ID)).toHaveLength(1);
        expect(
          (yield* db.poll.findUniqueOrThrow({ where: { id: pollId } })).notifiedClosureVersion,
        ).toBe(2);

        yield* db.teamMember.update({
          where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: AUSTIN_MEMBER_ID } },
          data: { disabled: true },
        });
        yield* db.poll.update({
          where: { id: pollId },
          data: { closedAt: new Date(0), closedByMemberId: null, closureVersion: 3 },
        });
        yield* ProcessPollClosures.run({ pollId }, Option.none());
        const third = yield* db.notification.findMany({
          where: { deleteKeys: { has: `poll::${pollId}` } },
        });
        expect(third).toHaveLength(4);
        expect(third.filter(({ memberId }) => memberId === AUSTIN_MEMBER_ID)).toHaveLength(2);
        expect(third.filter(({ memberId }) => memberId === BRUNO_MEMBER_ID)).toHaveLength(2);
      }).pipe(Effect.provide(services)),
  );

  it.effect.each([
    { case: "a disconnected peer's copy", peers: [disconnectedPeer] },
    { case: "a copy that stayed on chat", peers: [stayedOnChatCopy] },
    { case: "a copy whose host circle is gone", peers: copyOfGoneHost },
  ])("closes a due poll in $case, which members can no longer close", ({ peers }) =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.teamConnection.create({
        data: { status: "active", peers: { create: [...peers] } },
      });
      yield* db.poll.create({
        data: {
          id: pollId,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
          question: "When should we ship?",
          closesAt: new Date(-1),
          options: { create: [{ id: "closure-friday", label: "Friday", position: 0 }] },
        },
      });

      expect(yield* Effect.exit(assertCircleWritableViaPrisma(ALL_HANDS_TEAM_ID))).toStrictEqual(
        READ_ONLY,
      );

      yield* ProcessPollClosures.run({}, Option.none());

      expect(yield* db.poll.findUniqueOrThrow({ where: { id: pollId } })).toMatchObject({
        closedAt: new Date(0),
        closedByMemberId: null,
        closureVersion: 1,
        notifiedClosureVersion: 1,
      });
    }).pipe(Effect.provide(services)),
  );
});
