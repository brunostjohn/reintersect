import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import {
  type SpeakerClipOwner,
  VOICE_EMBEDDING_DIMS,
  Voiceprints,
} from "@reintersect/effect/services";
import { Array, Context, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import {
  createServerTestLayer,
  seedCircleVoiceMemo,
  seedPerson,
  seedRoomCall,
} from "#__test__/index";
import { VoiceApi } from "#api";
import { memoClipRange } from "./clipAccess";
import { VoiceApiLive } from "./clips";

vi.mock("#middleware/index", async () => {
  const definition = await import("#middleware/paid/definition");
  const seedIds = await import("@reintersect/database/seedIds");
  const { Effect: TestEffect, Layer: TestLayer } = await import("effect");

  const paid = new definition.Paid({
    paid: true,
    org: { id: seedIds.REINTERSECT_ORG_ID, name: "Reintersect" },
    member: {
      id: seedIds.BRUNO_MEMBER_ID,
      role: "owner",
      userId: seedIds.BRUNO_USER_ID,
      organizationId: seedIds.REINTERSECT_ORG_ID,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    },
    session: { userId: seedIds.BRUNO_USER_ID, activeOrganizationId: seedIds.REINTERSECT_ORG_ID },
    user: { id: seedIds.BRUNO_USER_ID, email: "bruno@example.com" },
  });

  return {
    CurrentPaid: definition.CurrentPaid,
    PaidMiddlewareLive: TestLayer.succeed(definition.PaidMiddleware, TestEffect.succeed(paid)),
  };
});

const FABIA_ONLY_TEAM_ID = "voiceclipsfabiaonly000001";

const SEEDED_AT = new Date("2026-10-20T09:00:00.000Z");

const VoiceTestApi = HttpApi.make("Api").add(VoiceApi);

const testLayer = Voiceprints.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(createServerTestLayer({ seed: true })),
);

const makeClient = Effect.gen(function* () {
  const services = yield* Effect.context<PrismaService | Voiceprints>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(VoiceTestApi).pipe(
      Layer.provide(VoiceApiLive),
      Layer.provide(
        Layer.mergeAll(
          Layer.succeedContext(
            services as Context.Context<Layer.Layer.Context<typeof VoiceApiLive>>,
          ),
          HttpServer.layerContext,
        ),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (path: string) =>
    Effect.promise(async () => {
      const response = await handler(new Request(`http://localhost${path}`), Context.empty());

      const text = await response.text();

      return {
        status: response.status,
        cacheControl: response.headers.get("cache-control"),
        location: response.headers.get("location"),
        body: text === "" ? null : JSON.parse(text),
      };
    });
});

interface SeedClipOptions {
  readonly owner: SpeakerClipOwner;
  readonly clipKey: string;
  readonly organizationId?: string;
  readonly speechMs?: number;
}

const seedClip = Effect.fn("test.seedClip")(function* ({
  owner,
  clipKey,
  organizationId = REINTERSECT_ORG_ID,
  speechMs = 4000,
}: SeedClipOptions) {
  const voiceprints = yield* Voiceprints;

  return yield* voiceprints.insertSpeakerClip({
    organizationId,
    owner,
    clipKey,
    startMs: 1200,
    endMs: 5400,
    speechMs,
    model: "wespeaker-resnet34-lm",
    modelVersion: "f0c48c2",
    embedding: null,
  });
});

const seedFabiaOnlyCircle = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.create({
    data: {
      id: FABIA_ONLY_TEAM_ID,
      name: "Fabia's corner",
      slug: "fabias-corner",
      emoji: "🎧",
      orgId: REINTERSECT_ORG_ID,
      createdAt: SEEDED_AT,
      head: { create: { createdAt: SEEDED_AT } },
      teamMembers: { create: { memberId: FABIA_MEMBER_ID, role: "owner" } },
    },
  });

  return FABIA_ONLY_TEAM_ID;
});

const memoFileUploadId = (memoId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.voiceMemo.findUniqueOrThrow({ where: { id: memoId }, select: { fileUploadId: true } }),
  ).pipe(Effect.map(({ fileUploadId }) => fileUploadId));

const VOICE_MODEL = "wespeaker-resnet34-lm";

const CURRENT_VOICE_VERSION = "f0c48c2";

const RETIRED_VOICE_VERSION = "a11ce00";

const minutesAfterSeed = (minutes: number) => new Date(SEEDED_AT.getTime() + minutes * 60_000);

interface SeedVoiceprintOptions {
  readonly personId: string;
  readonly minute: number;
  readonly channel?: "memo" | "personal" | "room";
  readonly modelVersion?: string;
}

const seedVoiceprint = Effect.fn("test.seedVoiceprint")(function* ({
  personId,
  minute,
  channel = "memo",
  modelVersion = CURRENT_VOICE_VERSION,
}: SeedVoiceprintOptions) {
  const db = yield* PrismaService;
  const voiceprints = yield* Voiceprints;

  const id = yield* voiceprints.insert({
    organizationId: REINTERSECT_ORG_ID,
    personId,
    model: VOICE_MODEL,
    modelVersion,
    embedding: Array.makeBy(VOICE_EMBEDDING_DIMS, (index) => (index === 0 ? 1 : 0)),
    speechMs: 4000,
    channel,
    source: "label",
    clipKey: `voice/clips/${REINTERSECT_ORG_ID}/${createId()}.wav`,
    clipStartMs: 0,
    clipEndMs: 4000,
    quality: 0.9,
  });

  yield* db.voiceprint.update({ where: { id }, data: { createdAt: minutesAfterSeed(minute) } });
});

const seedMemberPerson = (memberId: string, name: string) =>
  seedPerson({ name, kind: "member", memberId });

describe("memoClipRange", () => {
  it("reads the memo upload and range from a pseudo-key", () => {
    expect(Option.getOrNull(memoClipRange("memo:upload123#1200-5400"))).toEqual({
      fileUploadId: "upload123",
      startMs: 1200,
      endMs: 5400,
    });
  });

  it("rejects stored clip keys and malformed ranges", () => {
    expect(Option.isNone(memoClipRange(`voice/clips/${REINTERSECT_ORG_ID}/clip.wav`))).toBe(true);
    expect(Option.isNone(memoClipRange("memo:upload123#start-end"))).toBe(true);
    expect(Option.isNone(memoClipRange("memo:#1-2"))).toBe(true);
  });
});

describe("GET /voice/clips/:clipId", () => {
  it.scoped(
    "redirects a call member to a short-lived signed URL for a stored clip",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const { voiceIds } = yield* seedRoomCall({});
      const clipKey = `voice/clips/${REINTERSECT_ORG_ID}/${createId()}.wav`;
      const clipId = yield* seedClip({ owner: { callParticipantId: voiceIds[0] ?? "" }, clipKey });

      const response = yield* get(`/voice/clips/${clipId}`);

      expect(response.status).toBe(302);
      expect(response.cacheControl).toBe("private, no-store");
      expect(response.location).toBe(`https://aphrodite.cdn.reintersect.com/${clipKey}`);
    }, Effect.provide(testLayer)),
  );

  it.scoped(
    "answers 404 to a member outside the call's circle",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const teamId = yield* seedFabiaOnlyCircle;
      const { voiceIds } = yield* seedRoomCall({ teamId });
      const clipId = yield* seedClip({
        owner: { callParticipantId: voiceIds[0] ?? "" },
        clipKey: `voice/clips/${REINTERSECT_ORG_ID}/${createId()}.wav`,
      });

      const response = yield* get(`/voice/clips/${clipId}`);

      expect(response.status).toBe(404);
      expect(response.location).toBeNull();
    }, Effect.provide(testLayer)),
  );

  it.scoped(
    "returns the memo audio range for a memo pseudo-key",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
      const fileUploadId = yield* memoFileUploadId(memoId);
      const clipId = yield* seedClip({
        owner: { memoSpeakerId: speakerIds[0] ?? "" },
        clipKey: `memo:${fileUploadId}#1200-5400`,
      });

      const response = yield* get(`/voice/clips/${clipId}`);

      expect(response).toMatchObject({
        status: 200,
        body: { fileUploadId, startMs: 1200, endMs: 5400 },
      });
    }, Effect.provide(testLayer)),
  );

  it.scoped(
    "answers 404 for a memo clip in a circle the member is not in",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const teamId = yield* seedFabiaOnlyCircle;
      const { memoId, speakerIds } = yield* seedCircleVoiceMemo({ teamId });
      const fileUploadId = yield* memoFileUploadId(memoId);
      const clipId = yield* seedClip({
        owner: { memoSpeakerId: speakerIds[0] ?? "" },
        clipKey: `memo:${fileUploadId}#0-3000`,
      });

      const response = yield* get(`/voice/clips/${clipId}`);

      expect(response.status).toBe(404);
    }, Effect.provide(testLayer)),
  );

  it.scoped(
    "answers 404 for a clip stored in another workspace",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const { voiceIds } = yield* seedRoomCall({});
      const clipId = yield* seedClip({
        owner: { callParticipantId: voiceIds[0] ?? "" },
        clipKey: `voice/clips/${SANDBOX_ORG_ID}/${createId()}.wav`,
        organizationId: SANDBOX_ORG_ID,
      });

      const response = yield* get(`/voice/clips/${clipId}`);

      expect(response.status).toBe(404);
    }, Effect.provide(testLayer)),
  );
});

describe("GET /voice/speakers/clips", () => {
  it.scoped(
    "lists a call voice's clips to a member of the call, longest first",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const { voiceIds } = yield* seedRoomCall({});
      const owner = { callParticipantId: voiceIds[0] ?? "" };
      const short = yield* seedClip({
        owner,
        clipKey: `voice/clips/${REINTERSECT_ORG_ID}/${createId()}.wav`,
        speechMs: 3000,
      });
      const long = yield* seedClip({
        owner,
        clipKey: `voice/clips/${REINTERSECT_ORG_ID}/${createId()}.wav`,
        speechMs: 9000,
      });

      const response = yield* get(`/voice/speakers/clips?callParticipantId=${voiceIds[0]}`);

      expect(response).toMatchObject({
        status: 200,
        body: [
          { clipId: long, startMs: 1200, endMs: 5400, speechMs: 9000 },
          { clipId: short, startMs: 1200, endMs: 5400, speechMs: 3000 },
        ],
      });
    }, Effect.provide(testLayer)),
  );

  it.scoped(
    "lists a memo speaker's clips to a member of the memo's circle",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
      const fileUploadId = yield* memoFileUploadId(memoId);
      const clipId = yield* seedClip({
        owner: { memoSpeakerId: speakerIds[0] ?? "" },
        clipKey: `memo:${fileUploadId}#1200-5400`,
      });

      const response = yield* get(`/voice/speakers/clips?memoSpeakerId=${speakerIds[0]}`);

      expect(response).toMatchObject({ status: 200, body: [{ clipId, speechMs: 4000 }] });
    }, Effect.provide(testLayer)),
  );

  it.scoped(
    "answers 404 to a member outside the call's circle and 400 without a voice",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const teamId = yield* seedFabiaOnlyCircle;
      const { voiceIds } = yield* seedRoomCall({ teamId });

      yield* seedClip({
        owner: { callParticipantId: voiceIds[0] ?? "" },
        clipKey: `voice/clips/${REINTERSECT_ORG_ID}/${createId()}.wav`,
      });

      expect((yield* get(`/voice/speakers/clips?callParticipantId=${voiceIds[0]}`)).status).toBe(
        404,
      );
      expect((yield* get("/voice/speakers/clips")).status).toBe(400);
    }, Effect.provide(testLayer)),
  );
});

describe("GET /voice/me", () => {
  it.scoped(
    "counts the caller's own samples across channels for the current model version",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const personId = yield* seedMemberPerson(BRUNO_MEMBER_ID, "Bruno St John");

      yield* seedVoiceprint({ personId, minute: 0, modelVersion: RETIRED_VOICE_VERSION });
      yield* seedVoiceprint({ personId, minute: 1, channel: "memo" });
      yield* seedVoiceprint({ personId, minute: 2, channel: "personal" });
      yield* seedVoiceprint({ personId, minute: 3, channel: "room" });

      const response = yield* get("/voice/me");

      expect(response).toMatchObject({
        status: 200,
        cacheControl: "private, no-store",
        body: { samples: 3 },
      });
    }, Effect.provide(testLayer)),
  );

  it.scoped(
    "answers 0 once the workspace's newest sample is from a newer model version",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const bruno = yield* seedMemberPerson(BRUNO_MEMBER_ID, "Bruno St John");
      const fabia = yield* seedMemberPerson(FABIA_MEMBER_ID, "Fabia");

      yield* seedVoiceprint({ personId: bruno, minute: 0, modelVersion: RETIRED_VOICE_VERSION });
      yield* seedVoiceprint({ personId: bruno, minute: 1, modelVersion: RETIRED_VOICE_VERSION });
      yield* seedVoiceprint({ personId: fabia, minute: 2 });

      const response = yield* get("/voice/me");

      expect(response).toMatchObject({ status: 200, body: { samples: 0 } });
    }, Effect.provide(testLayer)),
  );

  it.scoped(
    "answers 0 to a member without a Person",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const fabia = yield* seedMemberPerson(FABIA_MEMBER_ID, "Fabia");

      yield* seedVoiceprint({ personId: fabia, minute: 0 });

      const response = yield* get("/voice/me");

      expect(response).toMatchObject({
        status: 200,
        cacheControl: "private, no-store",
        body: { samples: 0 },
      });
    }, Effect.provide(testLayer)),
  );

  it.scoped(
    "never counts another member's or an outside person's samples",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const bruno = yield* seedMemberPerson(BRUNO_MEMBER_ID, "Bruno St John");
      const fabia = yield* seedMemberPerson(FABIA_MEMBER_ID, "Fabia");
      const outsider = yield* seedPerson({ name: "Dana Scully" });

      yield* seedVoiceprint({ personId: bruno, minute: 0 });
      yield* Effect.forEach([1, 2, 3], (minute) => seedVoiceprint({ personId: fabia, minute }), {
        discard: true,
      });
      yield* seedVoiceprint({ personId: outsider, minute: 4 });

      const response = yield* get("/voice/me");

      expect(response).toMatchObject({ status: 200, body: { samples: 1 } });
    }, Effect.provide(testLayer)),
  );
});
