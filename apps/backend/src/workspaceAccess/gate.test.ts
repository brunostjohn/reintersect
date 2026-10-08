import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { APIError } from "better-auth";
import { ConfigProvider, Effect, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { CONNECT_INVITE_COOKIE, claimConnectInvite } from "#connect/inviteClaim";
import { createHostConnection } from "#connect/peers";
import { BRUNO_OWNER_FABIA_MEMBER, BRUNO_PAID, seedHostCircle } from "#connect/testFixtures";
import { workspaceCreationGate } from "./gate";

const TestLayer = createServerTestLayer({ seed: true });

const NOW = Date.parse("2026-10-07T12:00:00.000Z");

const SESSION = { user: { id: "user-1", email: "bo@gmail.com" } };

const waitlistOn = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["DISABLE_WAITLIST", "false"]])).pipe(
    ConfigProvider.orElse(() => ConfigProvider.fromEnv()),
  ),
);

const claimCookie = Effect.gen(function* () {
  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

  yield* TestClock.setTime(NOW);

  const { invite } = yield* createHostConnection({ paid: BRUNO_PAID, teamId, backfill: "none" });
  const nonce = yield* claimConnectInvite(invite.token);

  return `${CONNECT_INVITE_COOKIE}=${nonce}`;
});

describe("workspaceCreationGate", () => {
  it.effect("refuses a signed-in person without workspace access", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        workspaceCreationGate({ authSession: SESSION, cookieHeader: undefined }).pipe(waitlistOn),
      );

      expect(error).toBeInstanceOf(APIError);
      expect(error).toMatchObject({
        status: "FORBIDDEN",
        body: { message: "workspace_access_required" },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("trusts a server call that carries no session", () =>
    workspaceCreationGate({ authSession: null, cookieHeader: undefined }).pipe(
      waitlistOn,
      Effect.provide(TestLayer),
    ),
  );

  it.effect("lets someone with an approved waitlist row through", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.waitlist.create({ data: { email: "bo@gmail.com", accepted: true } });
      yield* workspaceCreationGate({ authSession: SESSION, cookieHeader: undefined }).pipe(
        waitlistOn,
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("lets someone holding a usable Connect claim through", () =>
    Effect.gen(function* () {
      const cookieHeader = yield* claimCookie;

      yield* workspaceCreationGate({ authSession: SESSION, cookieHeader }).pipe(waitlistOn);
    }).pipe(Effect.provide(TestLayer)),
  );
});
