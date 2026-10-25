import { RateLimiter } from "@effect/experimental";
import {
  HttpApi,
  HttpApiBuilder,
  HttpServer,
  HttpServerError,
  HttpServerRequest,
  HttpServerResponse,
} from "@effect/platform";
import { expect, layer } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CALL_SUMMARY_SCHEMA_VERSION, type CallSummary } from "@reintersect/calls";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  evictPublicRecap,
  hashSecret,
  issueRecapToken,
  PublicRecapQueries,
  publicRecapChromeKey,
  publicRecapTokenKey,
} from "@reintersect/effect/calls";
import { AnalyticsTestLayer, RedisTestLayer, runRedisCommand } from "@reintersect/effect/test";
import { Array, Effect, Layer, Tuple } from "effect";
import { PostgresTestLayer } from "#__test__/postgres";
import { CallRecapApi } from "#api";
import { seedCall, seedGuest } from "./callTestFixtures";
import { CallRecapApiLive } from "./recap";

const NOW_MS = Date.now();
const DAY_MS = 24 * 60 * 60_000;
const SEGMENT_SEQS = [0, 1, 2, 3, 4, 6, 7] as const;

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Launch moves to Thursday",
  overview: { text: "The team agreed to launch on Thursday.", cites: ["s0"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [{ owner: "g1", text: "Send the partner brief.", due: null, cites: ["s6"] }],
  topics: [
    {
      title: "Launch date",
      purpose: "decide",
      items: [
        { _tag: "point", text: "The copy review is the only blocker.", cites: ["s4"], details: [] },
        { _tag: "agreement", text: "Launch on Thursday.", cites: ["s0", "s6"] },
      ],
    },
  ],
};

const RecapApiLayer = HttpApiBuilder.api(HttpApi.make("Api").add(CallRecapApi)).pipe(
  Layer.provide(CallRecapApiLive),
  Layer.provideMerge(HttpApiBuilder.Router.Live),
  Layer.provideMerge(HttpApiBuilder.Middleware.layer),
);

const TestLayer = Layer.mergeAll(
  PublicRecapQueries.Default.pipe(Layer.provideMerge(PostgresTestLayer)),
  RedisTestLayer,
  AnalyticsTestLayer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const send = (path: string) =>
  Effect.gen(function* () {
    const app = yield* HttpApiBuilder.httpApp.pipe(Effect.provide(RecapApiLayer));

    const response = yield* app.pipe(
      Effect.provideService(
        HttpServerRequest.HttpServerRequest,
        HttpServerRequest.fromWeb(new Request(`http://backend.test${path}`)),
      ),
      Effect.provide(HttpServer.layerContext),
      Effect.catchAllCause((cause) =>
        Effect.map(HttpServerError.causeResponse(cause), Tuple.getFirst),
      ),
    );

    return HttpServerResponse.toWeb(response);
  }).pipe(Effect.scoped);

const getJson = (path: string) =>
  Effect.flatMap(send(path), (web) =>
    Effect.promise(async () => ({ status: web.status, body: await web.json() })),
  );

const chatBody = (text: string) =>
  JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });

const seedPublicRecap = Effect.fn("test.seedPublicRecap")(function* () {
  const db = yield* PrismaService;

  const callId = createId();

  yield* seedCall({ callId, status: "ended", startedAt: new Date(NOW_MS - DAY_MS) });

  const member = yield* db.callParticipant.create({
    data: {
      callId,
      kind: "member",
      identity: `member:${BRUNO_MEMBER_ID}`,
      memberId: BRUNO_MEMBER_ID,
      firstJoinedAt: new Date(NOW_MS - DAY_MS),
    },
  });
  const guest = yield* seedGuest({ callId, guestName: "Greta Guest" });
  const invite = yield* db.callInvite.create({
    data: { callId, email: `greta-${callId}@example.com`, invitedById: BRUNO_MEMBER_ID },
  });

  yield* db.callParticipant.update({
    where: { id: guest.id },
    data: { inviteId: invite.id, firstJoinedAt: new Date(NOW_MS - DAY_MS + 60_000) },
  });

  const session = yield* db.callListenSession.create({
    data: { callId, runId: createId(), startedAt: new Date(NOW_MS - DAY_MS) },
  });

  yield* db.callTranscriptSegment.createMany({
    data: Array.map(SEGMENT_SEQS, (seq) => ({
      callId,
      transcriptVersion: 0,
      seq,
      participantId: seq % 2 === 0 ? member.id : guest.id,
      listenSessionId: session.id,
      trackSid: "TR_test",
      startMs: seq * 1000,
      endMs: seq * 1000 + 900,
      text: `Line ${seq}`,
      wordCount: 2,
    })),
  });

  const messageIds = yield* Effect.forEach([1, 2, 3, 4, 5], (index) =>
    db.callChatMessage
      .create({
        data: {
          callId,
          participantId: index % 2 === 0 ? guest.id : member.id,
          body: chatBody(`Message ${index}`),
          createdAt: new Date(NOW_MS - DAY_MS + index * 1000),
        },
      })
      .pipe(Effect.map(({ id }) => id)),
  );

  yield* db.callChatReaction.createMany({
    data: [
      { callId, messageId: messageIds[0] ?? "", participantId: member.id, emoji: "🎉" },
      { callId, messageId: messageIds[0] ?? "", participantId: guest.id, emoji: "🎉" },
    ],
  });
  yield* db.call.update({
    where: { id: callId },
    data: { processingStatus: "ready", summary: SUMMARY, endedAt: new Date(NOW_MS - DAY_MS) },
  });

  const token = yield* issueRecapToken({ inviteId: invite.id, nowMs: NOW_MS });

  return { callId, guestId: guest.id, inviteId: invite.id, token };
});

const TRANSCRIPT_AND_CHAT_TEXT = [
  ...Array.map(SEGMENT_SEQS, (seq) => `Line ${seq}`),
  ...Array.map([1, 2, 3, 4, 5], (index) => `Message ${index}`),
  "🎉",
];

const PUBLIC_RECAP_FIELDS = [
  "call",
  "participants",
  "probableRefs",
  "summary",
  "viewerParticipantIds",
];

layer(TestLayer, { timeout: "180 seconds" })("public recap endpoints", (it) => {
  it.effect("serves the summary chrome with no transcript, chat, circle or conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { callId, guestId, inviteId, token } = yield* seedPublicRecap();
      const { status, body } = yield* getJson(`/call-recap/${token}`);
      const invite = yield* db.callInvite.findUniqueOrThrow({ where: { id: inviteId } });
      const circle = yield* db.team.findUniqueOrThrow({
        where: { id: ALL_HANDS_TEAM_ID },
        select: { name: true, emoji: true, slug: true },
      });
      const served = JSON.stringify(body);
      const withheld = [
        ...TRANSCRIPT_AND_CHAT_TEXT,
        "Launch plan",
        circle.name,
        circle.slug,
        circle.emoji,
      ];

      expect(status).toBe(200);
      expect(body).toMatchObject({
        call: { title: null, workspaceName: "Reintersect" },
        viewerParticipantIds: [guestId],
        summary: { headline: "Launch moves to Thursday" },
      });
      expect(Object.keys(body).sort()).toStrictEqual(PUBLIC_RECAP_FIELDS);
      expect(body.call).not.toHaveProperty("circle");
      expect(body.call).not.toHaveProperty("conversationTitle");
      expect(Array.filter(withheld, (text) => text !== "" && served.includes(text))).toEqual([]);
      expect(body.participants).toContainEqual(
        expect.objectContaining({ id: guestId, name: "Greta Guest", handle: "g1", joined: true }),
      );
      expect(invite.recapOpenedAt).toBeNull();
      expect(
        yield* runRedisCommand((redis) =>
          redis.exists(publicRecapChromeKey(callId), publicRecapTokenKey(hashSecret(token))),
        ),
      ).toBe(2);
    }),
  );

  it.effect("serves later reads from the cache until the call is evicted", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { callId, token } = yield* seedPublicRecap();

      yield* getJson(`/call-recap/${token}`);
      yield* db.call.update({ where: { id: callId }, data: { title: "Renamed call" } });

      const cached = yield* getJson(`/call-recap/${token}`);

      yield* evictPublicRecap(callId);

      const fresh = yield* getJson(`/call-recap/${token}`);

      expect(cached.body.call.title).toBeNull();
      expect(fresh.body.call.title).toBe("Renamed call");
    }),
  );

  it.effect("stops serving a share link once sharing stops and the call is evicted", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { callId } = yield* seedPublicRecap();
      const shareToken = "S".repeat(42) + callId.slice(0, 1);

      yield* db.call.update({ where: { id: callId }, data: { recapShareToken: shareToken } });

      const shared = yield* getJson(`/call-recap/${shareToken}`);

      yield* db.call.update({ where: { id: callId }, data: { recapShareToken: null } });
      yield* evictPublicRecap(callId);

      const revoked = yield* getJson(`/call-recap/${shareToken}`);

      expect(shared.status).toBe(200);
      expect(shared.body.viewerParticipantIds).toEqual([]);
      expect(revoked.status).toBe(404);
      expect(revoked.body).toMatchObject({ _tag: "CallRecapUnavailableError", reason: "unknown" });
    }),
  );

  it.effect("refuses an unknown or expired token", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { inviteId, token } = yield* seedPublicRecap();

      yield* db.callInvite.update({
        where: { id: inviteId },
        data: { recapExpiresAt: new Date(0) },
      });

      const expired = yield* getJson(`/call-recap/${token}`);
      const unknown = yield* getJson(`/call-recap/${"U".repeat(43)}`);

      expect(expired.body).toMatchObject({ reason: "expired" });
      expect(unknown.body).toMatchObject({ reason: "unknown" });
    }),
  );

  it.effect("has no transcript or chat path for a guest or a share token", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { callId, token } = yield* seedPublicRecap();
      const shareToken = "L".repeat(42) + callId.slice(0, 1);

      yield* db.call.update({ where: { id: callId }, data: { recapShareToken: shareToken } });

      const responses = yield* Effect.forEach(
        [
          `/call-recap/${token}/segments`,
          `/call-recap/${token}/segments?limit=50`,
          `/call-recap/${token}/chat`,
          `/call-recap/${shareToken}/segments?around=4`,
          `/call-recap/${shareToken}/chat?limit=50`,
        ],
        (path) =>
          Effect.flatMap(send(path), (web) =>
            Effect.promise(async () => ({ status: web.status, text: await web.text() })),
          ),
      );

      expect(Array.map(responses, ({ status }) => status)).toEqual([404, 404, 404, 404, 404]);
      expect(
        Array.filter(TRANSCRIPT_AND_CHAT_TEXT, (text) =>
          Array.some(responses, (response) => response.text.includes(text)),
        ),
      ).toEqual([]);
    }),
  );

  it.effect("carries the workspace logo and its transform time in the chrome", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { callId, token } = yield* seedPublicRecap();
      const previous = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
        select: { logo: true, imageTransformedAt: true },
      });
      const transformedAt = new Date(NOW_MS - DAY_MS);

      yield* db.organization.update({
        where: { id: REINTERSECT_ORG_ID },
        data: { logo: "org-logos/reintersect.png", imageTransformedAt: transformedAt },
      });

      const withLogo = yield* getJson(`/call-recap/${token}`);

      yield* db.organization.update({ where: { id: REINTERSECT_ORG_ID }, data: previous });
      yield* evictPublicRecap(callId);

      expect(withLogo.body.call).toMatchObject({
        workspaceName: "Reintersect",
        workspaceLogo: "org-logos/reintersect.png",
        workspaceLogoTransformedAt: transformedAt.getTime(),
      });
    }),
  );

  it.effect("keys the read limit by token so one server address never shares a bucket", () =>
    Effect.gen(function* () {
      const busy = "B".repeat(43);

      const reads = yield* Effect.forEach(Array.range(1, 121), () =>
        Effect.map(send(`/call-recap/${busy}`), ({ status }) => status),
      );
      const other = yield* send(`/call-recap/${"O".repeat(43)}`);

      expect(Array.dedupe(reads.slice(0, 120))).toEqual([404]);
      expect(reads[120]).toBe(429);
      expect(other.status).toBe(404);
    }),
  );

  it.effect("streams the processing status and closes on a terminal one", () =>
    Effect.gen(function* () {
      const { token } = yield* seedPublicRecap();

      const response = yield* send(`/call-recap/${token}/events`);
      const text = yield* Effect.promise(() => response.text());

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("text/event-stream");
      expect(text).toBe(
        `event: status\ndata: ${JSON.stringify({ processingStatus: "ready" })}\n\n`,
      );
    }),
  );
});
