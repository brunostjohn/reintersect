import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PublicRecapQueries } from "@reintersect/effect/calls";
import { connectViewAuthPath, connectViewSignInUrl } from "@reintersect/effect/schema";
import { LinkFetcher } from "@reintersect/effect/services";
import { SlackEmulator } from "@reintersect/effect/test/slackEmulator";
import { backendUrl, shareUrl } from "@reintersect/effect/utils";
import { Context, Effect, Layer } from "effect";
import { ConnectViewApi, ConnectViewAuthApi } from "#api";
import { ConnectViewApiLive } from "#connect/viewApi";
import { seedConnection } from "#connect/viewTestFixtures";
import { ConnectViewAuthApiLive } from "./authApi";
import {
  markRosterSynced,
  seedRosterMember,
  TEST_BROWSER_BINDING,
  ViewAuthEmulatedLayer,
} from "./testFixtures";

const ViewAuthTestApi = HttpApi.make("Api").add(ConnectViewApi).add(ConnectViewAuthApi);

const unexpected = (call: string) => () => Effect.dieMessage(`Unexpected ${call} call`);

const Handlers = Layer.mergeAll(ConnectViewApiLive, ConnectViewAuthApiLive).pipe(
  Layer.provide(
    Layer.mergeAll(
      Layer.succeed(
        LinkFetcher,
        LinkFetcher.make({
          fetchPage: unexpected("fetchPage"),
          fetchImage: unexpected("fetchImage"),
        }),
      ),
      Layer.succeed(
        PublicRecapQueries,
        PublicRecapQueries.make({
          inviteByTokenHash: unexpected("inviteByTokenHash"),
          inviteParticipantIds: unexpected("inviteParticipantIds"),
          callByShareToken: unexpected("callByShareToken"),
          callProcessingStatus: unexpected("callProcessingStatus"),
          chromeCall: unexpected("chromeCall"),
          chromeParticipants: unexpected("chromeParticipants"),
          speakerIds: unexpected("speakerIds"),
        }),
      ),
    ),
  ),
);

const makeClient = Effect.gen(function* () {
  const services = yield* Effect.context<Layer.Layer.Context<typeof Handlers>>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(ViewAuthTestApi).pipe(
      Layer.provide(Handlers),
      Layer.provide(Layer.mergeAll(Layer.succeedContext(services), HttpServer.layerContext)),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (url: string, init?: RequestInit) =>
    Effect.promise(() => handler(new Request(new URL(url, backendUrl), init), Context.empty()));
});

const json = (response: Response) => Effect.promise(() => response.json());

const location = (response: Response) => new URL(response.headers.get("location") ?? "");

const post = (payload: unknown): RequestInit => ({
  method: "POST",
  body: JSON.stringify(payload),
  headers: { "content-type": "application/json" },
});

describe("connect viewer sign-in over HTTP", () => {
  it.scopedLive(
    "walks from the gate through Slack to a session, then signs out",
    Effect.fn(function* () {
      const emulator = yield* SlackEmulator;
      const request = yield* makeClient;

      const { connectionId, key, slackPeerId } = yield* seedConnection;

      yield* markRosterSynced(slackPeerId);
      yield* seedRosterMember({ peerId: slackPeerId, externalUserId: emulator.people.ada.id });

      const view = `/connect/view/${connectionId}/${key}`;
      const gate = yield* request(`${view}/gate?purpose=page`);
      const begin = yield* request(
        connectViewSignInUrl({ backendUrl, connectionId, key, binding: TEST_BROWSER_BINDING }),
      );
      const consent = yield* emulator.signIn({
        authorizeUrl: location(begin).toString(),
        person: "ada",
      });
      const callback = yield* request(
        `/connect/view/auth/slack/callback?${new URLSearchParams({
          code: consent.code,
          state: consent.state,
        })}`,
      );
      const handoff = location(callback).searchParams.get("handoff");
      const redeemed = yield* request(
        "/connect/view/auth/handoff",
        post({ handoff, binding: TEST_BROWSER_BINDING }),
      );
      const session = yield* json(redeemed);
      const headers = { authorization: `Bearer ${session.token}` };
      const signedIn = yield* request(`${view}/circle`, { headers });
      const replayed = yield* request(
        "/connect/view/auth/handoff",
        post({ handoff, binding: TEST_BROWSER_BINDING }),
      );
      const unbound = yield* request("/connect/view/auth/handoff", post({ handoff }));
      const signedOut = yield* request(`${view}/auth/signout`, { method: "POST", headers });
      const afterSignOut = yield* request(`${view}/circle`, { headers });

      expect(gate.status).toBe(200);
      expect(Object.keys(yield* json(gate)).sort()).toEqual([
        "hostWorkspaceLogoUrl",
        "hostWorkspaceName",
        "provider",
        "state",
      ]);
      expect(begin.status).toBe(302);
      expect(location(begin).origin).toBe(emulator.url);
      expect(callback.status).toBe(302);
      expect(`${location(callback).origin}${location(callback).pathname}`).toBe(
        new URL(connectViewAuthPath({ connectionId, key }), shareUrl).toString(),
      );
      expect(redeemed.status).toBe(200);
      expect(Object.keys(session).sort()).toEqual([
        "avatarUrl",
        "displayName",
        "expiresAt",
        "provider",
        "token",
      ]);
      expect(session).toMatchObject({ displayName: "Ada Lovelace", provider: "slack" });
      expect(signedIn.status).toBe(200);
      expect(replayed.status).toBe(401);
      expect(yield* json(replayed)).toEqual({ _tag: "ConnectViewSignInRequiredError" });
      expect(unbound.status).toBe(400);
      expect(signedOut.status).toBe(204);
      expect(afterSignOut.status).toBe(401);
    }, Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.scopedLive(
    "answers 404 for an unknown connection or a wrong key, and 400 without a purpose or binding",
    Effect.fn(function* () {
      const request = yield* makeClient;

      const { connectionId, key } = yield* seedConnection;

      const unknown = yield* request(`/connect/view/unknown/${key}/gate?purpose=page`);
      const begin = yield* request(
        connectViewSignInUrl({
          backendUrl,
          connectionId,
          key: `${key}x`,
          binding: TEST_BROWSER_BINDING,
        }),
      );
      const unbound = yield* request(`/connect/view/${connectionId}/${key}/auth/begin`);
      const noPurpose = yield* request(`/connect/view/${connectionId}/${key}/gate`);

      expect(unknown.status).toBe(404);
      expect(yield* json(unknown)).toEqual({ _tag: "ConnectLinkInvalidError" });
      expect(begin.status).toBe(404);
      expect(begin.headers.get("location")).toBeNull();
      expect(unbound.status).toBe(400);
      expect(unbound.headers.get("location")).toBeNull();
      expect(noPurpose.status).toBe(400);
    }, Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.scopedLive(
    "answers 404 instead of redirecting when the callback state is not a verified link",
    Effect.fn(function* () {
      const request = yield* makeClient;

      const response = yield* request(
        `/connect/view/auth/slack/callback?${new URLSearchParams({
          code: "code",
          state: "https://evil.test/",
        })}`,
      );
      const unknownProvider = yield* request("/connect/view/auth/teams/callback?state=x");

      expect(response.status).toBe(404);
      expect(response.headers.get("location")).toBeNull();
      expect(unknownProvider.status).toBe(400);
    }, Effect.provide(ViewAuthEmulatedLayer)),
  );
});
