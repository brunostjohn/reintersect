import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import {
  ConnectLinkInvalidError,
  ConnectViewNotOnRosterError,
  ConnectViewSignInRequiredError,
} from "@reintersect/effect/errors";
import { connectViewAuthPath } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { SlackEmulator } from "@reintersect/effect/test/slackEmulator";
import { backendUrl, shareUrl } from "@reintersect/effect/utils";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Array, Effect, Exit, Option } from "effect";
import { takeOneTime } from "#connect/oneTimeStore";
import { seedConnection, seedReintersectOnlyConnection } from "#connect/viewTestFixtures";
import { beginViewerSignIn } from "./begin";
import { completeViewerSignIn } from "./callback";
import { requireViewerSession } from "./session";
import { CONNECT_VIEW_SIGN_IN_RATE_LIMIT, consumeSignInBudget } from "./signInLink";
import {
  formatViewSignInState,
  parseViewSignInState,
  redeemViewHandoff,
  viewSignInStateStore,
} from "./signInStore";
import {
  markRosterSynced,
  seedRosterMember,
  signInWithSlack,
  TEST_BROWSER_BINDING,
  ViewAuthEmulatedLayer,
} from "./testFixtures";

const SIGN_IN_REQUIRED = Exit.fail(new ConnectViewSignInRequiredError());

const signedInEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  return Array.filterMap(yield* posthog.getCapturedEvents, ({ event, properties }) =>
    Option.map(
      Option.liftPredicate(event, (name) => name === "connect_view_signed_in"),
      () => ({ provider: properties?.provider, result: properties?.result }),
    ),
  );
});

const sessionCount = (connectionId: string) =>
  Effect.flatMap(PrismaService, (db) => db.connectViewerSession.count({ where: { connectionId } }));

const seedSyncedConnection = Effect.gen(function* () {
  const emulator = yield* SlackEmulator;

  const link = yield* seedConnection;

  yield* markRosterSynced(link.slackPeerId);
  yield* seedRosterMember({ peerId: link.slackPeerId, externalUserId: emulator.people.ada.id });

  return link;
});

const authPage = ({ connectionId, key }: { connectionId: string; key: string }) =>
  new URL(connectViewAuthPath({ connectionId, key }), shareUrl).toString();

const withoutSearch = (url: URL) => `${url.origin}${url.pathname}`;

describe("beginViewerSignIn", () => {
  it.live("sends the person to Sign in with Slack with a single-use state", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedConnection;

      const { redirectUrl } = yield* beginViewerSignIn({
        connectionId,
        key,
        binding: TEST_BROWSER_BINDING,
      });

      const url = new URL(redirectUrl);
      const state = Option.getOrThrow(parseViewSignInState(url.searchParams.get("state") ?? ""));
      const stored = yield* takeOneTime({ store: viewSignInStateStore, id: state.id });

      expect(url.pathname).toBe("/openid/connect/authorize");
      expect(url.searchParams.get("scope")).toBe("openid profile");
      expect(url.searchParams.has("team")).toBe(false);
      expect(url.searchParams.get("redirect_uri")).toBe(
        new URL("/connect/view/auth/slack/callback", backendUrl).toString(),
      );
      expect(state).toStrictEqual({ id: state.id, connectionId, key });
      expect(state.id).toMatch(/^[\w-]{43}$/);
      expect(stored).toStrictEqual(
        Option.some({
          connectionId,
          key,
          provider: "slack",
          nonce: url.searchParams.get("nonce"),
          binding: TEST_BROWSER_BINDING,
        }),
      );
      expect(yield* takeOneTime({ store: viewSignInStateStore, id: state.id })).toStrictEqual(
        Option.none(),
      );
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("refuses a link whose key is wrong", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedConnection;

      const exit = yield* Effect.exit(
        beginViewerSignIn({ connectionId, key: `${key}x`, binding: TEST_BROWSER_BINDING }),
      );

      expect(exit).toStrictEqual(Exit.fail(new ConnectLinkInvalidError()));
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("sends a Discord connection to Discord's identify consent", () =>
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

      const { redirectUrl } = yield* beginViewerSignIn({
        connectionId,
        key,
        binding: TEST_BROWSER_BINDING,
      });
      const url = new URL(redirectUrl);

      expect(withoutSearch(url)).toBe("https://discord.com/oauth2/authorize");
      expect(url.searchParams.get("scope")).toBe("identify");
      expect(url.searchParams.get("redirect_uri")).toBe(
        new URL("/connect/view/auth/discord/callback", backendUrl).toString(),
      );
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );
});

describe("completeViewerSignIn", () => {
  it.live("signs a roster member in and hands the session over exactly once", () =>
    Effect.gen(function* () {
      const emulator = yield* SlackEmulator;

      const { connectionId, key } = yield* seedSyncedConnection;

      const { url } = yield* signInWithSlack({ connectionId, key, person: "ada" });
      const handoff = url.searchParams.get("handoff") ?? "";
      const session = yield* redeemViewHandoff({ handoff, binding: TEST_BROWSER_BINDING });
      const exit = yield* Effect.exit(
        requireViewerSession({ connectionId, key, authorization: `Bearer ${session.token}` }),
      );

      expect(withoutSearch(url)).toBe(authPage({ connectionId, key }));
      expect([...url.searchParams.keys()]).toEqual(["handoff"]);
      expect(handoff).toMatch(/^[\w-]{43}$/);
      expect(session).toMatchObject({
        displayName: emulator.people.ada.realName,
        provider: "slack",
      });
      expect(exit).toStrictEqual(Exit.void);
      expect(
        yield* Effect.exit(redeemViewHandoff({ handoff, binding: TEST_BROWSER_BINDING })),
      ).toStrictEqual(SIGN_IN_REQUIRED);
      expect(yield* signedInEvents).toEqual([{ provider: "slack", result: "granted" }]);
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("never hands a session to a browser that didn't start the sign-in", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedSyncedConnection;

      const { url } = yield* signInWithSlack({ connectionId, key, person: "ada" });
      const handoff = url.searchParams.get("handoff") ?? "";
      const elsewhere = yield* Effect.exit(
        redeemViewHandoff({ handoff, binding: hashSecret("another-browser") }),
      );
      const afterwards = yield* Effect.exit(
        redeemViewHandoff({ handoff, binding: TEST_BROWSER_BINDING }),
      );

      expect(elsewhere).toStrictEqual(SIGN_IN_REQUIRED);
      expect(afterwards).toStrictEqual(SIGN_IN_REQUIRED);
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("still signs the person in when analytics is down", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { connectionId, key } = yield* seedSyncedConnection;

      yield* posthog.failCaptures;

      const { url } = yield* signInWithSlack({ connectionId, key, person: "ada" });

      expect([...url.searchParams.keys()]).toEqual(["handoff"]);
      expect(yield* sessionCount(connectionId)).toBe(1);
      expect(yield* signedInEvents).toEqual([]);
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("tells someone outside the channel who they signed in as", () =>
    Effect.gen(function* () {
      const emulator = yield* SlackEmulator;

      const { connectionId, key } = yield* seedSyncedConnection;

      const { url } = yield* signInWithSlack({ connectionId, key, person: "grace" });
      const handoff = url.searchParams.get("handoff") ?? "";

      expect(withoutSearch(url)).toBe(authPage({ connectionId, key }));
      expect([...url.searchParams.keys()]).toEqual(["handoff"]);
      expect(url.toString()).not.toContain(encodeURIComponent(emulator.people.grace.realName));
      expect(
        yield* Effect.exit(redeemViewHandoff({ handoff, binding: TEST_BROWSER_BINDING })),
      ).toStrictEqual(
        Exit.fail(new ConnectViewNotOnRosterError({ displayName: emulator.people.grace.realName })),
      );
      expect(yield* sessionCount(connectionId)).toBe(0);
      expect(yield* signedInEvents).toEqual([{ provider: "slack", result: "not_member" }]);
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("turns away someone who left the channel", () =>
    Effect.gen(function* () {
      const emulator = yield* SlackEmulator;

      const { connectionId, key, slackPeerId } = yield* seedSyncedConnection;

      yield* seedRosterMember({
        peerId: slackPeerId,
        externalUserId: emulator.people.linus.id,
        state: "left",
      });

      const { url } = yield* signInWithSlack({ connectionId, key, person: "linus" });
      const handoff = url.searchParams.get("handoff") ?? "";

      expect(
        yield* Effect.exit(redeemViewHandoff({ handoff, binding: TEST_BROWSER_BINDING })),
      ).toStrictEqual(
        Exit.fail(new ConnectViewNotOnRosterError({ displayName: emulator.people.linus.realName })),
      );
      expect(yield* sessionCount(connectionId)).toBe(0);
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("asks for patience and schedules a sync when the roster was never synced", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      const { connectionId, key, slackPeerId } = yield* seedConnection;

      const { url } = yield* signInWithSlack({ connectionId, key, person: "ada" });
      const scheduled = Array.filter(
        yield* jobs.getScheduledJobs,
        ({ jobId }) => jobId === "connect-chat-roster-sync",
      );

      expect(Object.fromEntries(url.searchParams)).toEqual({ gate: "pending" });
      expect(scheduled).toMatchObject([{ payload: { peerId: slackPeerId } }]);
      expect(scheduled[0]?.idempotencyKey).toMatch(new RegExp(`^${slackPeerId}-gate-\\d+$`));
      expect(yield* sessionCount(connectionId)).toBe(0);
      expect(yield* signedInEvents).toEqual([]);
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("signs in a member who joined before the first full sync", () =>
    Effect.gen(function* () {
      const emulator = yield* SlackEmulator;
      const jobs = yield* BackgroundJobsTest;

      const { connectionId, key, slackPeerId } = yield* seedConnection;

      yield* seedRosterMember({ peerId: slackPeerId, externalUserId: emulator.people.ada.id });

      const seededJobs = Array.copy(yield* jobs.getScheduledJobs);
      const { url } = yield* signInWithSlack({ connectionId, key, person: "ada" });

      expect([...url.searchParams.keys()]).toEqual(["handoff"]);
      expect(yield* jobs.getScheduledJobs).toEqual(seededJobs);
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("fails when the person declines, and when Slack sends no code", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedSyncedConnection;

      const begin = Effect.map(
        beginViewerSignIn({ connectionId, key, binding: TEST_BROWSER_BINDING }),
        ({ redirectUrl }) => Option.fromNullable(new URL(redirectUrl).searchParams.get("state")),
      );

      const denied = yield* completeViewerSignIn({
        provider: "slack",
        state: yield* begin,
        code: Option.none(),
        error: Option.some("access_denied"),
      });
      const codeless = yield* completeViewerSignIn({
        provider: "slack",
        state: yield* begin,
        code: Option.none(),
        error: Option.none(),
      });

      expect(denied.redirectUrl).toBe(`${authPage({ connectionId, key })}?gate=failed`);
      expect(codeless.redirectUrl).toBe(`${authPage({ connectionId, key })}?gate=failed`);
      expect(yield* sessionCount(connectionId)).toBe(0);
      expect(yield* signedInEvents).toEqual([
        { provider: "slack", result: "failed" },
        { provider: "slack", result: "failed" },
      ]);
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("fails a replayed callback, because the state and the code are single-use", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedSyncedConnection;

      const { consent } = yield* signInWithSlack({ connectionId, key, person: "ada" });
      const replayed = yield* completeViewerSignIn({
        provider: "slack",
        state: Option.some(consent.state),
        code: Option.some(consent.code),
        error: Option.none(),
      });

      expect(replayed.redirectUrl).toBe(`${authPage({ connectionId, key })}?gate=failed`);
      expect(yield* sessionCount(connectionId)).toBe(1);
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("fails when Slack refuses the code", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedSyncedConnection;

      const { redirectUrl: authorizeUrl } = yield* beginViewerSignIn({
        connectionId,
        key,
        binding: TEST_BROWSER_BINDING,
      });
      const completed = yield* completeViewerSignIn({
        provider: "slack",
        state: Option.fromNullable(new URL(authorizeUrl).searchParams.get("state")),
        code: Option.some("not-a-code"),
        error: Option.none(),
      });

      expect(completed.redirectUrl).toBe(`${authPage({ connectionId, key })}?gate=failed`);
      expect(yield* sessionCount(connectionId)).toBe(0);
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("fails a code that was issued for another sign-in attempt", () =>
    Effect.gen(function* () {
      const emulator = yield* SlackEmulator;

      const { connectionId, key } = yield* seedSyncedConnection;

      const first = yield* beginViewerSignIn({ connectionId, key, binding: TEST_BROWSER_BINDING });
      const second = yield* beginViewerSignIn({ connectionId, key, binding: TEST_BROWSER_BINDING });
      const consent = yield* emulator.signIn({ authorizeUrl: first.redirectUrl, person: "ada" });
      const completed = yield* completeViewerSignIn({
        provider: "slack",
        state: Option.fromNullable(new URL(second.redirectUrl).searchParams.get("state")),
        code: Option.some(consent.code),
        error: Option.none(),
      });

      expect(completed.redirectUrl).toBe(`${authPage({ connectionId, key })}?gate=failed`);
      expect(yield* sessionCount(connectionId)).toBe(0);
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("fails a Slack state that comes back on the Discord callback", () =>
    Effect.gen(function* () {
      const emulator = yield* SlackEmulator;

      const { connectionId, key } = yield* seedSyncedConnection;

      const { redirectUrl: authorizeUrl } = yield* beginViewerSignIn({
        connectionId,
        key,
        binding: TEST_BROWSER_BINDING,
      });
      const consent = yield* emulator.signIn({ authorizeUrl, person: "ada" });
      const completed = yield* completeViewerSignIn({
        provider: "discord",
        state: Option.some(consent.state),
        code: Option.some(consent.code),
        error: Option.none(),
      });

      expect(completed.redirectUrl).toBe(`${authPage({ connectionId, key })}?gate=failed`);
      expect(yield* sessionCount(connectionId)).toBe(0);
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("spends the sign-in budget only on a callback whose state was taken", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedSyncedConnection;

      const { redirectUrl: authorizeUrl } = yield* beginViewerSignIn({
        connectionId,
        key,
        binding: TEST_BROWSER_BINDING,
      });

      yield* Effect.replicateEffect(
        consumeSignInBudget({ connectionId, key, step: "callback" }),
        CONNECT_VIEW_SIGN_IN_RATE_LIMIT,
        { discard: true },
      );

      const junk = yield* completeViewerSignIn({
        provider: "slack",
        state: Option.some(formatViewSignInState({ id: "junk", connectionId, key })),
        code: Option.some("code"),
        error: Option.none(),
      });
      const real = yield* Effect.flip(
        completeViewerSignIn({
          provider: "slack",
          state: Option.fromNullable(new URL(authorizeUrl).searchParams.get("state")),
          code: Option.some("code"),
          error: Option.none(),
        }),
      );

      expect(junk.redirectUrl).toBe(`${authPage({ connectionId, key })}?gate=failed`);
      expect(real._tag).toBe("RateLimitError");
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("sends an expired sign-in back to the gate of its own verified link", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedSyncedConnection;

      const completed = yield* completeViewerSignIn({
        provider: "slack",
        state: Option.some(formatViewSignInState({ id: "expired", connectionId, key })),
        code: Option.some("code"),
        error: Option.none(),
      });

      expect(completed.redirectUrl).toBe(`${authPage({ connectionId, key })}?gate=failed`);
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("never redirects for a state it cannot verify", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedSyncedConnection;

      const exits = yield* Effect.forEach(
        [
          Option.none(),
          Option.some("https://evil.test/"),
          Option.some(formatViewSignInState({ id: "x", connectionId, key: `${key}x` })),
          Option.some(formatViewSignInState({ id: "x", connectionId: "unknown", key })),
        ],
        (state) =>
          Effect.exit(
            completeViewerSignIn({
              provider: "slack",
              state,
              code: Option.some("code"),
              error: Option.none(),
            }),
          ),
      );

      expect(exits).toStrictEqual(exits.map(() => Exit.fail(new ConnectLinkInvalidError())));
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );

  it.live("signs a Discord roster member in through identify", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key } = yield* seedReintersectOnlyConnection;
      const peerId = createId();

      yield* db.teamConnectionPeer.create({
        data: {
          id: peerId,
          connectionId,
          kind: "discord",
          role: "peer",
          status: "active",
          displayName: "Acme Guild",
          chatChannelId: "9000",
          chatChannelKind: "text",
        },
      });
      yield* markRosterSynced(peerId);
      yield* seedRosterMember({ peerId, externalUserId: "D_ADA" });

      const { redirectUrl: authorizeUrl } = yield* beginViewerSignIn({
        connectionId,
        key,
        binding: TEST_BROWSER_BINDING,
      });
      const { redirectUrl } = yield* completeViewerSignIn({
        provider: "discord",
        state: Option.fromNullable(new URL(authorizeUrl).searchParams.get("state")),
        code: Option.some("discord-code"),
        error: Option.none(),
      });
      const session = yield* redeemViewHandoff({
        handoff: new URL(redirectUrl).searchParams.get("handoff") ?? "",
        binding: TEST_BROWSER_BINDING,
      });

      expect(session).toMatchObject({
        displayName: "Ada",
        provider: "discord",
        avatarUrl: expect.stringContaining("/embed/avatars/"),
      });
      expect(yield* db.connectViewerSession.findMany({ where: { connectionId } })).toMatchObject([
        { peerId, provider: "discord", externalUserId: "D_ADA" },
      ]);
      expect(yield* signedInEvents).toEqual([{ provider: "discord", result: "granted" }]);
    }).pipe(Effect.provide(ViewAuthEmulatedLayer)),
  );
});
