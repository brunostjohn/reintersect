import { describe, expect, it } from "@effect/vitest";
import { prepareCallSummaryInput } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { externalIdentity, summaryHandlesByParticipant } from "@reintersect/effect/calls";
import { Array, Effect, HashSet, Option } from "effect";
import { expectTypeOf } from "vitest";
import { CALL_SELECT, circleMemoryCall } from "#memory/callSelect";
import { callSpeakers } from "#memory/callTurns";
import { CallTestLayer, seedCall } from "./callTestFixtures";
import { MINUTE_PARTICIPANT_SELECT, minutePeople } from "./live/minuteInputs";
import { buildCallSummaryInput } from "./summaryInput";
import { loadCallSummarySource } from "./summarySource";

const SUMMARY_CALL_ID = "connected-firewall-summary";

const MEMORY_CALL_ID = "connected-firewall-memory";

const DANA_JOINED_AT = new Date("2026-09-22T10:02:00.000Z");

const seedConnectedSpeaker = Effect.fn("test.seedConnectedSpeaker")(function* (callId: string) {
  const db = yield* PrismaService;

  yield* seedCall({ callId, processingStatus: "summarizing" });

  const connection = yield* db.teamConnection.create({ data: { status: "active" } });
  const peer = yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "peer",
      status: "active",
      displayName: "Rocicorp",
    },
  });
  const actor = yield* db.actor.create({
    data: {
      kind: "external",
      sourcePeerId: peer.id,
      externalUserId: "rocicorp-member-dana",
      displayName: "Dana Reyes",
      externalWorkspaceName: "Rocicorp",
    },
  });

  return yield* db.callParticipant.create({
    data: {
      id: `${callId}-dana`,
      callId,
      kind: "external",
      identity: externalIdentity(actor.id),
      actorId: actor.id,
      guestName: "Dana Reyes",
      firstJoinedAt: DANA_JOINED_AT,
    },
  });
});

describe("calls in connected circles", () => {
  it("reads no memory while loading a summary source", () => {
    expectTypeOf<
      Effect.Effect.Context<ReturnType<typeof loadCallSummarySource>>
    >().toEqualTypeOf<PrismaService>();
  });

  it.effect(
    "summarises a connected person as a guest from their workspace with a guest handle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const dana = yield* seedConnectedSpeaker(SUMMARY_CALL_ID);
        const source = yield* loadCallSummarySource({
          callId: SUMMARY_CALL_ID,
          transcriptVersion: 0,
        });
        const input = buildCallSummaryInput(source);
        const { prompt, external } = prepareCallSummaryInput(input);
        const rows = yield* db.callParticipant.findMany({
          where: { callId: SUMMARY_CALL_ID },
          select: {
            id: true,
            kind: true,
            memberId: true,
            personId: true,
            firstJoinedAt: true,
            createdAt: true,
            person: { select: { memberId: true } },
          },
        });
        const recapHandles = summaryHandlesByParticipant({
          participants: Array.map(rows, ({ person, ...row }) => ({
            ...row,
            personMemberId: person?.memberId ?? null,
          })),
          speakerIds: new Set<string>(),
        });

        expect(source.participants).toContainEqual(
          expect.objectContaining({
            id: dana.id,
            kind: "guest",
            memberId: null,
            name: "Dana Reyes (Rocicorp)",
            email: null,
          }),
        );
        expect(input.participants).toContainEqual({
          handle: "g2",
          name: "Dana Reyes (Rocicorp)",
          kind: "guest",
          startedTheCall: false,
          emailDomain: null,
        });
        expect(Array.filter(input.participants, ({ handle }) => handle.startsWith("m"))).toEqual([
          expect.objectContaining({ handle: "m1", kind: "member" }),
          expect.objectContaining({ handle: "m2", kind: "member" }),
        ]);
        expect(recapHandles.get(dana.id)).toBe("g2");
        expect(external).toBe(true);
        expect(prompt).toContain("Dana Reyes (Rocicorp)");
      }).pipe(Effect.provide(CallTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "attributes a connected person in memory and live minutes without a member seat",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const dana = yield* seedConnectedSpeaker(MEMORY_CALL_ID);
        const call = yield* db.call
          .findUniqueOrThrow({ where: { id: MEMORY_CALL_ID }, select: CALL_SELECT })
          .pipe(Effect.flatMap(circleMemoryCall));
        const speakers = callSpeakers(call, HashSet.empty());
        const participants = yield* db.callParticipant.findMany({
          where: { callId: MEMORY_CALL_ID },
          select: MINUTE_PARTICIPANT_SELECT,
        });
        const people = minutePeople({
          participants,
          finals: [],
          roster: [],
          present: [],
          away: [],
        });

        expect(speakers.guests).toContainEqual(
          expect.objectContaining({
            participantId: dana.id,
            name: "Dana Reyes (Rocicorp)",
            memberId: null,
          }),
        );
        expect(Array.map(speakers.members, ({ participantId }) => participantId)).not.toContain(
          dana.id,
        );
        expect(people).toContainEqual(
          expect.objectContaining({
            handle: "g2",
            name: "Dana Reyes · Rocicorp",
            guest: true,
            participantId: Option.some(dana.id),
            memberId: Option.none(),
          }),
        );
      }).pipe(Effect.provide(CallTestLayer)),
    { timeout: 60_000 },
  );
});
