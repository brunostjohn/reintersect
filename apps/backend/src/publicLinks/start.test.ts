import { Cookies } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_USER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { appUrl } from "@reintersect/effect/utils";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Array, ConfigProvider, Effect, Option } from "effect";
import { workspaceAccess } from "#workspaceAccess/index";
import { bindPublicLinkClaim, consumePublicLinkClaim } from "./claim";
import { createPublicLinksTestLayer, seedPostLink, sendPublicLinkRequest } from "./testFixtures";

const AUTH_URL = new URL("/auth", appUrl).toString();

const PUBLIC_LINK_CLAIM_COOKIE = "reintersect_public_link_claim";

const SIGNUP_EMAIL = "new-person@gmail.com";

const start = (token: string) =>
  sendPublicLinkRequest(`/public-links/${token}/start`, {
    headers: { "x-forwarded-for": "203.0.113.7" },
  });

const claimCookie = (response: Response) =>
  Cookies.get(Cookies.fromSetCookie(response.headers.getSetCookie()), PUBLIC_LINK_CLAIM_COOKIE);

const cookieHeader = (nonce: string) => `other=1; ${PUBLIC_LINK_CLAIM_COOKIE}=${nonce}`;

const claimNonce = (response: Response) =>
  Option.match(claimCookie(response), { onNone: () => "", onSome: ({ value }) => value });

const capturedEvents = (event: string) =>
  Effect.flatMap(PosthogTest, ({ getCapturedEvents }) => getCapturedEvents).pipe(
    Effect.map(Array.filter((captured) => captured.event === event)),
  );

describe("public link conversion start", () => {
  it.scoped(
    "claims a live link onto an httpOnly cookie and sends the visitor to sign in",
    Effect.fn(function* () {
      const { token, linkId } = yield* seedPostLink();

      const response = yield* start(token);
      const usable = yield* bindPublicLinkClaim({
        cookieHeader: cookieHeader(claimNonce(response)),
        email: SIGNUP_EMAIL,
      });
      const started = yield* capturedEvents("public_link_conversion_started");

      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(AUTH_URL);
      expect(Option.getOrNull(claimCookie(response))?.options).toMatchObject({
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      });
      expect(usable).toBe(true);
      expect(started).toMatchObject([
        {
          distinctId: `public-link:${hashSecret(token)}`,
          properties: { link_kind: "post", target_link_id: linkId },
        },
      ]);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "still sends the visitor of a dead or malformed link to sign in, without a claim",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token } = yield* seedPostLink();

      yield* db.organization.update({
        where: { id: REINTERSECT_ORG_ID },
        data: { publicLinksEnabled: false },
      });

      const responses = [yield* start(token), yield* start("short")];
      const started = yield* capturedEvents("public_link_conversion_started");

      for (const response of responses) {
        expect(response.status).toBe(303);
        expect(response.headers.get("location")).toBe(AUTH_URL);
        expect(claimCookie(response)).toStrictEqual(Option.none());
      }
      expect(started).toStrictEqual([]);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops claiming once the address passes the hourly limit, but still redirects",
    Effect.fn(function* () {
      const { token } = yield* seedPostLink();

      const allowed = yield* Effect.replicateEffect(start(token), 20);
      const limited = yield* start(token);
      const started = yield* capturedEvents("public_link_conversion_started");

      expect(Array.every(allowed, (response) => Option.isSome(claimCookie(response)))).toBe(true);
      expect(limited.status).toBe(303);
      expect(limited.headers.get("location")).toBe(AUTH_URL);
      expect(claimCookie(limited)).toStrictEqual(Option.none());
      expect(started).toHaveLength(20);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "lets only the first email that signs up with a claim through, resends included",
    Effect.fn(function* () {
      const { token } = yield* seedPostLink();

      const claimed = cookieHeader(claimNonce(yield* start(token)));
      const first = { cookieHeader: claimed, email: "First@Example.com" };
      const second = { cookieHeader: claimed, email: "second@example.com" };

      const firstSignup = yield* bindPublicLinkClaim(first);
      const resend = yield* bindPublicLinkClaim({ ...first, email: "first@example.com" });
      const secondSignup = yield* bindPublicLinkClaim(second);
      const unclaimed = yield* bindPublicLinkClaim({
        cookieHeader: cookieHeader("missing"),
        email: SIGNUP_EMAIL,
      });

      expect([firstSignup, resend, secondSignup]).toStrictEqual([true, true, false]);
      expect(unclaimed).toBe(false);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "grants workspace access through a claim to the first email only",
    Effect.fn(function* () {
      const { token } = yield* seedPostLink();

      const claimed = cookieHeader(claimNonce(yield* start(token)));
      const accessFor = (email: string) =>
        workspaceAccess({ userId: BRUNO_USER_ID, email, cookieHeader: claimed }).pipe(
          Effect.withConfigProvider(
            ConfigProvider.fromMap(new Map([["DISABLE_WAITLIST", "false"]])).pipe(
              ConfigProvider.orElse(() => ConfigProvider.fromEnv()),
            ),
          ),
        );

      const first = yield* accessFor(SIGNUP_EMAIL);
      const second = yield* accessFor("someone-else@gmail.com");

      expect(first).toStrictEqual(Option.some("public_link"));
      expect(second).toStrictEqual(Option.none());
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "attributes the first workspace created after a claimed sign-up, once",
    Effect.fn(function* () {
      const { token, linkId } = yield* seedPostLink();

      const nonce = claimNonce(yield* start(token));
      const signup = { cookieHeader: cookieHeader(nonce), email: SIGNUP_EMAIL };
      const signedUp = yield* bindPublicLinkClaim(signup);
      const consume = consumePublicLinkClaim({
        cookieHeader: cookieHeader(nonce),
        workspaceId: "workspace-created",
        userId: BRUNO_USER_ID,
      });

      yield* consume;
      yield* consume;

      const usable = yield* bindPublicLinkClaim(signup);
      const created = yield* capturedEvents("public_link_workspace_created");

      expect(signedUp).toBe(true);
      expect(usable).toBe(false);
      expect(created).toMatchObject([
        {
          distinctId: BRUNO_USER_ID,
          properties: {
            link_kind: "post",
            target_link_id: linkId,
            target_workspace_id: "workspace-created",
          },
        },
      ]);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
