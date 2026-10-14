import type { AnalyticsService, Mux, S3Service } from "@reintersect/effect/services";
import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { Clock, Context, Duration, Effect, Layer } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { ConnectViewApi } from "#api";
import { CONNECT_VIEWER_ROSTER_RECHECK } from "#connect/viewAuth/session";
import { seedRosterMember, seedViewerSession } from "#connect/viewAuth/testFixtures";
import { ConnectViewApiLive } from "./viewApi";
import { seedChatConversation, seedChatMessage } from "./viewChatFixtures";
import { minutesAfterBase, seedConnection, seedPost } from "./viewTestFixtures";

const SLACK_SLUG_POST_ID =
  "qa-run-the-nightly-export-to-s3-failed-twice-this-week-with-a-timeout-on-the-a554fe3x";

const VIEWER = "U_AARON";

const ViewTestApi = HttpApi.make("Api").add(ConnectViewApi);

const createTestLayer = () =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

const makeViewClient = Effect.gen(function* () {
  const services = yield* Effect.context<
    AnalyticsService | Mux | PrismaService | RateLimiter.RateLimiter | S3Service
  >();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(ViewTestApi).pipe(
      Layer.provide(ConnectViewApiLive),
      Layer.provide(
        Layer.mergeAll(
          Layer.succeedContext(
            services as Context.Context<Layer.Layer.Context<typeof ConnectViewApiLive>>,
          ),
          HttpServer.layerContext,
        ),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (path: string, init?: RequestInit) =>
    Effect.promise(() => handler(new Request(`http://localhost${path}`, init), Context.empty()));
});

const seedSignedInViewer = Effect.gen(function* () {
  const link = yield* seedConnection;

  yield* seedRosterMember({ peerId: link.slackPeerId, externalUserId: VIEWER });

  const { authorization } = yield* seedViewerSession({
    connectionId: link.connectionId,
    linkNonce: link.linkNonce,
    peerId: link.slackPeerId,
    externalUserId: VIEWER,
  });

  return { ...link, headers: { authorization } };
});

const body = (response: Response) => Effect.promise(() => response.json());

describe("connect view HTTP paths", () => {
  it.scopedLive(
    "opens a conversation whose Slack slug id is longer than 64 characters",
    Effect.fn(function* () {
      const request = yield* makeViewClient;

      const { teamId, connectionId, key, headers } = yield* seedSignedInViewer;

      yield* seedPost({
        id: SLACK_SLUG_POST_ID,
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Nightly export failed twice",
        createdAt: minutesAfterBase(0),
      });

      const base = `/connect/view/${connectionId}/${key}/conversations`;
      const conversation = yield* request(`${base}/${SLACK_SLUG_POST_ID}`, { headers });
      const replies = yield* request(`${base}/${SLACK_SLUG_POST_ID}/replies`, { headers });
      const around = yield* request(`${base}?around=${SLACK_SLUG_POST_ID}`, { headers });
      const older = yield* request(
        `${base}?cursor=1790000000000.${SLACK_SLUG_POST_ID}&direction=older`,
        { headers },
      );

      expect(SLACK_SLUG_POST_ID.length).toBeGreaterThan(64);
      expect(conversation.status).toBe(200);
      expect(yield* body(conversation)).toMatchObject({ id: SLACK_SLUG_POST_ID });
      expect(replies.status).toBe(200);
      expect(around.status).toBe(200);
      expect(older.status).toBe(200);
    }, Effect.provide(createTestLayer())),
  );
});

describe("connect view chat route", () => {
  it.scopedLive(
    "pages the chat, opens one conversation and resolves a link to one message",
    Effect.fn(function* () {
      const request = yield* makeViewClient;

      const { teamId, connectionId, key, headers } = yield* seedSignedInViewer;

      const conversation = yield* seedChatConversation({
        teamId,
        title: "Launch date",
        createdAt: minutesAfterBase(0),
      });
      const loose = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Morning all",
      });
      const filed = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Thursday works",
        postId: conversation.id,
      });

      const base = `/connect/view/${connectionId}/${key}/chat`;
      const tail = yield* request(`${base}?limit=1`, { headers });
      const older = yield* request(`${base}?limit=1&cursor=${filed.entryId}&direction=backward`, {
        headers,
      });
      const around = yield* request(`${base}?around=${loose.id}`, { headers });
      const opened = yield* request(`${base}?conversation=${conversation.id}`, { headers });
      const missing = yield* request(`${base}?around=unknown-message`, { headers });
      const hidden = yield* request(`${base}?conversation=unknown-conversation`, { headers });

      expect(tail.status).toBe(200);
      expect(yield* body(tail)).toMatchObject({
        items: [{ kind: "message", id: filed.entryId, messageId: filed.id }],
        previousCursor: filed.entryId,
        nextCursor: null,
        anchorId: null,
      });
      expect(yield* body(older)).toMatchObject({
        items: [{ kind: "message", id: loose.entryId, conversation: null }],
      });
      expect(yield* body(around)).toMatchObject({ anchorId: loose.id });
      expect(yield* body(opened)).toMatchObject({
        items: [
          { messageId: filed.id, conversation: { id: conversation.id, title: "Launch date" } },
        ],
      });
      expect(missing.status).toBe(404);
      expect(yield* body(missing)).toEqual({ _tag: "ConnectViewItemNotFoundError", kind: "reply" });
      expect(hidden.status).toBe(404);
      expect(yield* body(hidden)).toMatchObject({ _tag: "NotFoundError" });
    }, Effect.provide(createTestLayer())),
  );
});

describe("connect view session", () => {
  it.scopedLive(
    "answers 401 on every JSON route without a session and 200 with one",
    Effect.fn(function* () {
      const request = yield* makeViewClient;

      const { teamId, connectionId, key, headers } = yield* seedSignedInViewer;
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Launch plan",
        createdAt: minutesAfterBase(0),
      });

      const base = `/connect/view/${connectionId}/${key}`;
      const opened = {
        method: "POST",
        body: JSON.stringify({ kind: "circle" }),
        headers: { "content-type": "application/json" },
      };
      const routes: ReadonlyArray<readonly [string, RequestInit]> = [
        [`${base}/circle`, {}],
        [`${base}/conversations`, {}],
        [`${base}/conversations/${post.id}`, {}],
        [`${base}/conversations/${post.id}/replies`, {}],
        [`${base}/conversations/${post.id}/calls/unknown`, {}],
        [`${base}/chat`, {}],
        [`${base}/start`, { method: "POST" }],
        [`${base}/opened`, opened],
      ];

      const signedOut = yield* Effect.forEach(routes, ([path, init]) => request(path, init));

      const signedIn = yield* Effect.forEach(routes, ([path, init]) =>
        request(path, { ...init, headers: { ...init.headers, ...headers } }),
      );

      expect(signedOut.map(({ status }) => status)).toEqual(routes.map(() => 401));
      expect(yield* Effect.forEach(signedOut, body)).toEqual(
        routes.map(() => ({ _tag: "ConnectViewSignInRequiredError" })),
      );
      expect(signedIn.map(({ status }) => status)).toEqual([
        200, 200, 200, 200, 404, 200, 200, 204,
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.scopedLive(
    "answers 404 for a wrong key whether or not a session is sent",
    Effect.fn(function* () {
      const request = yield* makeViewClient;

      const { connectionId, key, headers } = yield* seedSignedInViewer;

      const path = `/connect/view/${connectionId}/${key}x/circle`;
      const signedOut = yield* request(path);
      const signedIn = yield* request(path, { headers });

      expect([signedOut.status, signedIn.status]).toEqual([404, 404]);
      expect(yield* body(signedIn)).toEqual({ _tag: "ConnectLinkInvalidError" });
    }, Effect.provide(createTestLayer())),
  );

  it.scopedLive(
    "answers 403 with the display name once the person has left the channel",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const request = yield* makeViewClient;

      const { connectionId, key, headers, slackPeerId } = yield* seedSignedInViewer;

      const now = yield* Clock.currentTimeMillis;

      yield* db.connectChannelMember.updateMany({
        where: { peerId: slackPeerId, externalUserId: VIEWER },
        data: { state: "left" },
      });
      yield* db.connectViewerSession.updateMany({
        where: { connectionId },
        data: { checkedAt: new Date(now - Duration.toMillis(CONNECT_VIEWER_ROSTER_RECHECK)) },
      });

      const left = yield* request(`/connect/view/${connectionId}/${key}/circle`, { headers });

      expect(left.status).toBe(403);
      expect(yield* body(left)).toEqual({
        _tag: "ConnectViewNotOnRosterError",
        displayName: "Aaron",
      });
    }, Effect.provide(createTestLayer())),
  );
});
