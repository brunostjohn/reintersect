import { createHash } from "node:crypto";
import { HttpApi, HttpApiBuilder, HttpServerRequest } from "@effect/platform";
import { NodeContext, NodeHttpServer } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { PushTokenApi } from "#api";
import { BetterAuth, ProductUsage } from "#services/index";
import { PushTokenApiLive } from "./pushTokens";

vi.mock("#services/index", async () => {
  const { Context } = await import("effect");
  return {
    BetterAuth: Context.GenericTag("PushTokenTestBetterAuth"),
    ProductUsage: Context.GenericTag("PushTokenTestProductUsage"),
  };
});

const EXPO_TOKEN = "ExpoPushToken[shared-device]";

interface TokenRow {
  id: string;
  expoPushToken: string;
  userId: string;
  sessionTokenHash: string;
}

const makeClient = () => {
  const rows: TokenRow[] = [];
  const database = Layer.succeed(PrismaService, {
    userPushToken: {
      upsert: ({
        where,
        create,
        update,
      }: {
        where: { expoPushToken: string };
        create: TokenRow;
        update: Partial<TokenRow>;
      }) =>
        Effect.sync(() => {
          const row = rows.find(({ expoPushToken }) => expoPushToken === where.expoPushToken);
          if (row) {
            Object.assign(row, update);
            return row;
          }
          const created = { ...create, id: "token-1" };
          rows.push(created);
          return created;
        }),
      deleteMany: ({ where }: { where: { expoPushToken: string; userId: string } }) =>
        Effect.sync(() => {
          const index = rows.findIndex(
            (row) => row.expoPushToken === where.expoPushToken && row.userId === where.userId,
          );
          if (index < 0) return { count: 0 };
          rows.splice(index, 1);
          return { count: 1 };
        }),
    },
  } as never);
  const auth = Layer.succeed(BetterAuth, {
    session: {
      get: (_headers: unknown, disableCookieCache: boolean) =>
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          const userId = request.headers["x-test-user-id"];
          const current = disableCookieCache ? request.headers["x-test-active-user-id"] : userId;
          return {
            session:
              current && current !== "revoked"
                ? { userId: current, token: `session-${current}` }
                : null,
            user: userId ? { id: userId, email: `${userId}@example.com` } : null,
          };
        }),
    },
  } as never);
  const usage = Layer.succeed(ProductUsage, { recordFromHeaders: () => Effect.void } as never);
  const api = HttpApi.make("Api").add(PushTokenApi);
  const { handler, dispose } = HttpApiBuilder.toWebHandler(
    Layer.mergeAll(
      HttpApiBuilder.api(api).pipe(
        Layer.provide(PushTokenApiLive),
        Layer.provide(Layer.mergeAll(database, auth, usage, NodeContext.layer)),
      ) as Layer.Layer<HttpApi.Api>,
      NodeHttpServer.layerContext,
    ),
  );

  const call = (path: "register" | "unregister", userId: string, activeUserId: string) =>
    handler(
      new Request(`http://localhost/push-tokens/${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-test-user-id": userId,
          "x-test-active-user-id": activeUserId,
        },
        body: JSON.stringify(
          path === "register"
            ? { expoPushToken: EXPO_TOKEN, platform: "ios" }
            : { expoPushToken: EXPO_TOKEN },
        ),
      }),
    );

  return { call, dispose, rows };
};

describe("registered push token HTTP boundary", () => {
  it("binds a token to the current session, transfers re-registration, and protects unregister", async () => {
    const client = makeClient();
    try {
      const revoked = await client.call("register", "user-a", "revoked");
      expect(revoked.status).toBe(401);
      expect(client.rows).toHaveLength(0);

      const first = await client.call("register", "user-a", "user-a");
      expect(first.status).toBe(200);
      expect(client.rows).toMatchObject([{ userId: "user-a" }]);
      expect(client.rows[0]?.sessionTokenHash).toBe(
        createHash("sha256").update("session-user-a").digest("hex"),
      );

      const stale = await client.call("register", "user-a", "user-b");
      expect(stale.status).toBe(401);
      expect(client.rows[0]?.userId).toBe("user-a");

      const transferred = await client.call("register", "user-b", "user-b");
      expect(transferred.status).toBe(200);
      expect(client.rows).toHaveLength(1);
      expect(client.rows[0]).toMatchObject({ userId: "user-b" });

      const otherUser = await client.call("unregister", "user-a", "user-a");
      expect(otherUser.status).toBe(200);
      expect(await otherUser.json()).toEqual({ removed: false });
      expect(client.rows).toHaveLength(1);

      const owner = await client.call("unregister", "user-b", "user-b");
      expect(owner.status).toBe(200);
      expect(await owner.json()).toEqual({ removed: true });
      expect(client.rows).toHaveLength(0);
    } finally {
      await client.dispose();
    }
  });
});
