import type { ActivitySignal } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { dmStreamKey, memberSignalsOf } from "@reintersect/effect/schema";
import { RedisTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { recordActivityMemberSignals } from "#activity/recordSignals";
import { dmAgentRepliedSignals, newDirectMessageSignals } from "./directMessages";

const T0 = new Date("2026-10-20T09:00:00.000Z");

const DOC = { type: "doc", content: [] };

interface SendOptions {
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly at: Date;
  readonly kind?: "message" | "agent";
}

const send = ({ fromMemberId, toMemberId, at, kind = "message" }: SendOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberChatMessage.create({
      data: { content: DOC, fromMemberId, toMemberId, createdAt: at, kind },
      select: { id: true, createdAt: true },
    }),
  );

const record = (signals: ReadonlyArray<ActivitySignal>) =>
  recordActivityMemberSignals(
    Array.flatMap(signals, (signal) =>
      Array.map(memberSignalsOf(signal), (member) => ({
        signal: member,
        context: signal.context,
        deleteKeys: [],
      })),
    ),
  );

const withDbs = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(Layer.merge(createAllDbsLayer({ seed: true }), RedisTestLayer)));

describe("direct message signal builders", () => {
  it.effect(
    "keys the message by its pair stream key and settles it when the recipient already replied",
    () =>
      withDbs(
        Effect.gen(function* () {
          const message = yield* send({
            fromMemberId: FABIA_MEMBER_ID,
            toMemberId: BRUNO_MEMBER_ID,
            at: T0,
          });
          const reply = yield* send({
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            at: new Date(T0.getTime() + 1000),
          });
          const signals = yield* newDirectMessageSignals({
            payload: { messageId: message.id },
            context: {},
            memberIds: [BRUNO_MEMBER_ID],
          });
          const [recorded] = yield* record(signals);

          expect(signals).toMatchObject([
            {
              kind: "new-direct-message",
              subject: { kind: "dm", id: FABIA_MEMBER_ID },
              position: { streamKind: "dm", key: dmStreamKey(T0.getTime(), message.id) },
              actorId: FABIA_MEMBER_ID,
              audience: [
                {
                  memberId: BRUNO_MEMBER_ID,
                  repliedThroughKey: dmStreamKey(reply.createdAt.getTime(), reply.id),
                  request: { identity: `dm:${message.id}`, mode: "conversational" },
                },
              ],
            },
          ]);
          expect(recorded?.request).toBe("settledOnArrival");
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "does not count the agent's own answer as the asker's reply",
    () =>
      withDbs(
        Effect.gen(function* () {
          const answer = yield* send({
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            at: T0,
            kind: "agent",
          });
          const signals = yield* dmAgentRepliedSignals({
            payload: { messageId: answer.id },
            context: {},
            memberIds: [BRUNO_MEMBER_ID],
          });
          const [recorded] = yield* record(signals);

          expect(signals[0]?.audience).toMatchObject([
            { memberId: BRUNO_MEMBER_ID, reason: "agentAnswered" },
          ]);
          expect(recorded?.request).toBe("open");
        }),
      ),
    { timeout: 60_000 },
  );
});
