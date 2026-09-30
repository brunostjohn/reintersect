import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import {
  LIVEKIT_TRACK_SOURCE_MICROPHONE,
  LIVEKIT_TRACK_TYPE_AUDIO,
  type LiveKitParticipant,
} from "@reintersect/effect/services";
import { Effect } from "effect";
import { CallsConfigProvider, callRoutesTestLayer, FABIA_AUTH, seedCall } from "./callTestFixtures";
import { confirmMemberConnection } from "./memberConnection";

const fabiaInRoom: LiveKitParticipant = {
  sid: "PA_fabia",
  identity: `member:${FABIA_MEMBER_ID}`,
  name: "Fabia",
  kind: 0,
  metadata: "",
  attributes: {},
  joinedAtMs: null,
  tracks: [
    {
      sid: "TR_fabia_mic",
      type: LIVEKIT_TRACK_TYPE_AUDIO,
      source: LIVEKIT_TRACK_SOURCE_MICROPHONE,
      muted: false,
    },
  ],
};

const RoomWithFabia = callRoutesTestLayer({
  liveKit: { listParticipants: () => Effect.succeed([fabiaInRoom]) },
});

const provideRoom = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(RoomWithFabia));

describe("confirmMemberConnection", () => {
  it.effect("opens a session only for a connection LiveKit reports under the caller", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
      yield* confirmMemberConnection({ callId, participantSid: "PA_forged", auth: FABIA_AUTH });

      expect(yield* db.callParticipantSession.findMany({ where: { callId } })).toEqual([]);

      yield* confirmMemberConnection({ callId, participantSid: "PA_fabia", auth: FABIA_AUTH });

      const sessions = yield* db.callParticipantSession.findMany({ where: { callId } });

      expect(sessions.map(({ participantSid }) => participantSid)).toEqual(["PA_fabia"]);
      expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
        presentMemberCount: 1,
      });
    }).pipe(provideRoom),
  );
});
