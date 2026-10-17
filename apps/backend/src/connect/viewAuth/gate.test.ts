import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { ConnectLinkInvalidError, RateLimitError } from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Array, Effect, Exit } from "effect";
import { rotateLink } from "#connect/link";
import { BRUNO_PAID } from "#connect/testFixtures";
import { CONNECT_VIEW_INVALID_KEY_RATE_LIMIT } from "#connect/viewContext";
import { seedConnection, seedReintersectOnlyConnection } from "#connect/viewTestFixtures";
import { loadViewGate } from "./gate";
import { ViewAuthServerLayer } from "./testFixtures";

const gateEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  return Array.filter(
    yield* posthog.getCapturedEvents,
    ({ event }) => event === "connect_view_gate_shown",
  );
});

describe("loadViewGate", () => {
  it.effect("names the host workspace and the provider, and nothing about the circle", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedConnection;

      const gate = yield* loadViewGate({ connectionId, key, purpose: "page" });

      expect(gate).toStrictEqual({
        hostWorkspaceName: "Reintersect",
        hostWorkspaceLogoUrl: gate.hostWorkspaceLogoUrl,
        provider: "slack",
        state: "open",
      });
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("records the gate once per page view and never for a link preview", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedConnection;

      yield* loadViewGate({ connectionId, key, purpose: "og" });
      yield* loadViewGate({ connectionId, key, purpose: "page" });

      expect(yield* gateEvents).toMatchObject([
        {
          distinctId: `connect-view:${hashSecret(key)}`,
          groups: { organization: REINTERSECT_ORG_ID },
          properties: { target_connection_id: connectionId, provider: "slack" },
        },
      ]);
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("reports Discord for a connection whose chat peer is a Discord channel", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key } = yield* seedReintersectOnlyConnection;

      yield* db.teamConnectionPeer.create({
        data: {
          id: createId(),
          connectionId,
          kind: "discord",
          role: "peer",
          status: "active",
          displayName: "Acme Guild",
          chatChannelId: "9000",
          chatChannelKind: "text",
        },
      });

      const gate = yield* loadViewGate({ connectionId, key, purpose: "og" });

      expect(gate).toMatchObject({ provider: "discord", state: "open" });
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("stays open as ended after the chat channel disconnects", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key, slackPeerId } = yield* seedConnection;

      yield* db.teamConnectionPeer.update({
        where: { id: slackPeerId },
        data: { status: "disconnected", disconnectedAt: new Date(0), rosterFrozenAt: new Date(0) },
      });

      const gate = yield* loadViewGate({ connectionId, key, purpose: "page" });

      expect(gate).toMatchObject({ provider: "slack", state: "ended" });
      expect(yield* gateEvents).toHaveLength(1);
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("tells an old link that it was rotated, without recording a gate view", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedConnection;

      yield* rotateLink({ connectionId, paid: BRUNO_PAID });

      const gate = yield* loadViewGate({ connectionId, key, purpose: "page" });

      expect(gate).toMatchObject({ provider: "slack", state: "rotated" });
      expect(yield* gateEvents).toEqual([]);
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("spends the invalid-key budget on keys that do not match", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedConnection;

      const exits = yield* Effect.forEach(
        Array.range(1, CONNECT_VIEW_INVALID_KEY_RATE_LIMIT + 1),
        (attempt) =>
          Effect.exit(loadViewGate({ connectionId, key: `${key}${attempt}`, purpose: "og" })),
      );
      const valid = yield* loadViewGate({ connectionId, key, purpose: "og" });

      expect(exits.at(-1)).toStrictEqual(
        Exit.fail(new RateLimitError({ message: "Too many requests, try again shortly" })),
      );
      expect(valid.state).toBe("open");
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("knows nothing about an unknown connection or one without a chat peer", () =>
    Effect.gen(function* () {
      const reintersectOnly = yield* seedReintersectOnlyConnection;

      const unknown = yield* Effect.exit(
        loadViewGate({ connectionId: "unknown", key: reintersectOnly.key, purpose: "page" }),
      );
      const noChatPeer = yield* Effect.exit(loadViewGate({ ...reintersectOnly, purpose: "page" }));

      expect(unknown).toStrictEqual(Exit.fail(new ConnectLinkInvalidError()));
      expect(noChatPeer).toStrictEqual(Exit.fail(new ConnectLinkInvalidError()));
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );
});
