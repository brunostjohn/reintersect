import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  ConnectLinkInvalidError,
  ConnectViewNotOnRosterError,
  ConnectViewSignInRequiredError,
} from "@reintersect/effect/errors";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Array, Duration, Effect, Exit, TestClock } from "effect";
import { rotateLink } from "#connect/link";
import { BRUNO_PAID, seedSlackPeer } from "#connect/testFixtures";
import { CONNECT_VIEW_RATE_LIMIT, consumeViewBudget } from "#connect/viewContext";
import { seedConnection } from "#connect/viewTestFixtures";
import {
  CONNECT_VIEWER_ROSTER_RECHECK,
  CONNECT_VIEWER_SESSION_TTL,
  requireViewerSession,
  signOutViewer,
} from "./session";
import { seedRosterMember, seedViewerSession, ViewAuthServerLayer } from "./testFixtures";

const VIEWER = "U_AARON";

const SIGN_IN_REQUIRED = Exit.fail(new ConnectViewSignInRequiredError());

const seedSignedInViewer = Effect.gen(function* () {
  const link = yield* seedConnection;

  yield* seedRosterMember({ peerId: link.slackPeerId, externalUserId: VIEWER });

  const session = yield* seedViewerSession({
    connectionId: link.connectionId,
    linkNonce: link.linkNonce,
    peerId: link.slackPeerId,
    externalUserId: VIEWER,
  });

  return { ...link, ...session };
});

const storedSession = (token: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectViewerSession.findUniqueOrThrow({ where: { tokenHash: hashSecret(token) } }),
  );

describe("createViewerSession", () => {
  it.effect("stores only the token hash, bound to the link nonce, for thirty days", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, linkNonce, slackPeerId, token } = yield* seedSignedInViewer;
      const rows = yield* db.connectViewerSession.findMany({ where: { connectionId } });

      expect(token).toMatch(/^[\w-]{43}$/);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        tokenHash: hashSecret(token),
        peerId: slackPeerId,
        provider: "slack",
        externalUserId: VIEWER,
        linkNonceHash: hashSecret(linkNonce),
        expiresAt: new Date(Duration.toMillis(CONNECT_VIEWER_SESSION_TTL)),
        revokedAt: null,
      });
      expect(JSON.stringify(rows)).not.toContain(token);
      expect(JSON.stringify(rows)).not.toContain(linkNonce);
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );
});

describe("requireViewerSession", () => {
  it.effect("lets a signed-in roster member through", () =>
    Effect.gen(function* () {
      const { connectionId, key, authorization } = yield* seedSignedInViewer;

      const exit = yield* Effect.exit(requireViewerSession({ connectionId, key, authorization }));

      expect(exit).toStrictEqual(Exit.void);
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("asks for a sign-in without a token, with a malformed one or with an unknown one", () =>
    Effect.gen(function* () {
      const { connectionId, key, token } = yield* seedSignedInViewer;

      const exits = yield* Effect.forEach(
        [undefined, "", "Bearer ", token, `Basic ${token}`, `Bearer ${token}x`],
        (authorization) => Effect.exit(requireViewerSession({ connectionId, key, authorization })),
      );

      expect(exits).toStrictEqual(exits.map(() => SIGN_IN_REQUIRED));
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("rejects a wrong key before it looks at the session", () =>
    Effect.gen(function* () {
      const { connectionId, key, authorization } = yield* seedSignedInViewer;

      const exit = yield* Effect.exit(
        requireViewerSession({ connectionId, key: `${key}x`, authorization }),
      );

      expect(exit).toStrictEqual(Exit.fail(new ConnectLinkInvalidError()));
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("refuses a session that belongs to another connection", () =>
    Effect.gen(function* () {
      const { authorization } = yield* seedSignedInViewer;
      const other = yield* seedConnection;

      const exit = yield* Effect.exit(
        requireViewerSession({ connectionId: other.connectionId, key: other.key, authorization }),
      );

      expect(exit).toStrictEqual(SIGN_IN_REQUIRED);
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("signs everyone out when the host rotates the link and drops their sessions", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key, authorization } = yield* seedSignedInViewer;
      const other = yield* seedSignedInViewer;

      const rotated = yield* rotateLink({ connectionId, paid: BRUNO_PAID });
      const rotatedKey = new URL(rotated.readOnlyUrl).pathname.split("/").at(-1) ?? "";

      const oldLink = yield* Effect.exit(
        requireViewerSession({ connectionId, key, authorization }),
      );
      const newLink = yield* Effect.exit(
        requireViewerSession({ connectionId, key: rotatedKey, authorization }),
      );

      expect(rotatedKey).not.toBe(key);
      expect(oldLink).toStrictEqual(Exit.fail(new ConnectLinkInvalidError()));
      expect(newLink).toStrictEqual(SIGN_IN_REQUIRED);
      expect(yield* db.connectViewerSession.count({ where: { connectionId } })).toBe(0);
      expect(
        yield* db.connectViewerSession.count({ where: { connectionId: other.connectionId } }),
      ).toBe(1);
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("expires after thirty days", () =>
    Effect.gen(function* () {
      const { connectionId, key, authorization } = yield* seedSignedInViewer;

      yield* TestClock.adjust(Duration.subtract(CONNECT_VIEWER_SESSION_TTL, Duration.minutes(1)));

      const before = yield* Effect.exit(requireViewerSession({ connectionId, key, authorization }));

      yield* TestClock.adjust(Duration.minutes(1));

      const after = yield* Effect.exit(requireViewerSession({ connectionId, key, authorization }));

      expect(before).toStrictEqual(Exit.void);
      expect(after).toStrictEqual(SIGN_IN_REQUIRED);
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("does not recheck the roster inside the daily window", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key, authorization, slackPeerId, token } = yield* seedSignedInViewer;

      yield* db.connectChannelMember.updateMany({
        where: { peerId: slackPeerId, externalUserId: VIEWER },
        data: { state: "left" },
      });
      yield* TestClock.adjust(
        Duration.subtract(CONNECT_VIEWER_ROSTER_RECHECK, Duration.minutes(1)),
      );

      const exit = yield* Effect.exit(requireViewerSession({ connectionId, key, authorization }));

      expect(exit).toStrictEqual(Exit.void);
      expect(yield* storedSession(token)).toMatchObject({
        checkedAt: new Date(0),
        revokedAt: null,
      });
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("rechecks the roster after a day and keeps a member signed in", () =>
    Effect.gen(function* () {
      const { connectionId, key, authorization, token } = yield* seedSignedInViewer;

      yield* TestClock.adjust(CONNECT_VIEWER_ROSTER_RECHECK);

      const exit = yield* Effect.exit(requireViewerSession({ connectionId, key, authorization }));

      expect(exit).toStrictEqual(Exit.void);
      expect(yield* storedSession(token)).toMatchObject({
        checkedAt: new Date(Duration.toMillis(CONNECT_VIEWER_ROSTER_RECHECK)),
        revokedAt: null,
      });
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("revokes someone who left the channel at the daily recheck", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key, authorization, slackPeerId, token } = yield* seedSignedInViewer;

      yield* db.connectChannelMember.updateMany({
        where: { peerId: slackPeerId, externalUserId: VIEWER },
        data: { state: "left" },
      });
      yield* TestClock.adjust(CONNECT_VIEWER_ROSTER_RECHECK);

      const left = yield* Effect.exit(requireViewerSession({ connectionId, key, authorization }));
      const again = yield* Effect.exit(requireViewerSession({ connectionId, key, authorization }));

      expect(left).toStrictEqual(
        Exit.fail(new ConnectViewNotOnRosterError({ displayName: "Aaron" })),
      );
      expect(again).toStrictEqual(SIGN_IN_REQUIRED);
      expect((yield* storedSession(token)).revokedAt).toStrictEqual(
        new Date(Duration.toMillis(CONNECT_VIEWER_ROSTER_RECHECK)),
      );
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("keeps a forgotten person while they stay, then drops them once they leave", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key, authorization, slackPeerId } = yield* seedSignedInViewer;
      const member = { peerId: slackPeerId, externalUserId: VIEWER };

      yield* db.connectChannelMember.updateMany({
        where: member,
        data: { forgottenAt: new Date(0), displayName: "" },
      });
      yield* TestClock.adjust(CONNECT_VIEWER_ROSTER_RECHECK);

      const present = yield* Effect.exit(
        requireViewerSession({ connectionId, key, authorization }),
      );

      yield* db.connectChannelMember.updateMany({ where: member, data: { state: "left" } });
      yield* TestClock.adjust(CONNECT_VIEWER_ROSTER_RECHECK);

      const left = yield* Effect.exit(requireViewerSession({ connectionId, key, authorization }));

      expect(present).toStrictEqual(Exit.void);
      expect(left).toStrictEqual(
        Exit.fail(new ConnectViewNotOnRosterError({ displayName: "Aaron" })),
      );
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("signs out a replaced chat peer's readers at once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key, linkNonce, authorization, slackPeerId } =
        yield* seedSignedInViewer;

      yield* db.teamConnectionPeer.update({
        where: { id: slackPeerId },
        data: { status: "gone", disconnectedAt: new Date(0) },
      });

      const replacementPeerId = yield* seedSlackPeer({ connectionId });

      yield* seedRosterMember({ peerId: replacementPeerId, externalUserId: VIEWER });

      const replacement = yield* seedViewerSession({
        connectionId,
        linkNonce,
        peerId: replacementPeerId,
        externalUserId: VIEWER,
      });
      const stale = yield* requireViewerSession({ connectionId, key, authorization }).pipe(
        Effect.exit,
      );
      const current = yield* Effect.exit(
        requireViewerSession({ connectionId, key, authorization: replacement.authorization }),
      );

      expect(stale).toStrictEqual(SIGN_IN_REQUIRED);
      expect(current).toStrictEqual(Exit.void);
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("spends the link's view budget on every request without a session", () =>
    Effect.gen(function* () {
      const { connectionId, key, authorization } = yield* seedSignedInViewer;

      yield* consumeViewBudget({ connectionId, key }).pipe(
        Effect.replicateEffect(CONNECT_VIEW_RATE_LIMIT, { discard: true }),
      );

      const signedIn = yield* Effect.exit(
        requireViewerSession({ connectionId, key, authorization }),
      );
      const failures = yield* Effect.forEach([undefined, "Bearer unknown"], (header) =>
        Effect.flip(requireViewerSession({ connectionId, key, authorization: header })),
      );

      expect(signedIn).toStrictEqual(Exit.void);
      expect(Array.map(failures, ({ _tag }) => _tag)).toStrictEqual([
        "RateLimitError",
        "RateLimitError",
      ]);
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("keeps answering from a frozen roster after the channel disconnects", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key, authorization, slackPeerId } = yield* seedSignedInViewer;

      yield* db.teamConnectionPeer.update({
        where: { id: slackPeerId },
        data: { status: "disconnected", disconnectedAt: new Date(0), rosterFrozenAt: new Date(0) },
      });
      yield* TestClock.adjust(CONNECT_VIEWER_ROSTER_RECHECK);

      const exit = yield* Effect.exit(requireViewerSession({ connectionId, key, authorization }));

      expect(exit).toStrictEqual(Exit.void);
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );
});

describe("signOutViewer", () => {
  it.effect("revokes the session it is called with and nobody else's", () =>
    Effect.gen(function* () {
      const { connectionId, key, linkNonce, slackPeerId, authorization } =
        yield* seedSignedInViewer;
      const other = yield* seedViewerSession({
        connectionId,
        linkNonce,
        peerId: slackPeerId,
        externalUserId: VIEWER,
      });

      yield* signOutViewer({ connectionId, key, authorization });
      yield* signOutViewer({ connectionId, key, authorization });
      yield* signOutViewer({ connectionId, key, authorization: undefined });

      const signedOut = yield* Effect.exit(
        requireViewerSession({ connectionId, key, authorization }),
      );
      const untouched = yield* Effect.exit(
        requireViewerSession({ connectionId, key, authorization: other.authorization }),
      );

      expect(signedOut).toStrictEqual(SIGN_IN_REQUIRED);
      expect(untouched).toStrictEqual(Exit.void);
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );

  it.effect("leaves a session on another connection alone", () =>
    Effect.gen(function* () {
      const { connectionId, key, authorization } = yield* seedSignedInViewer;
      const other = yield* seedConnection;

      yield* signOutViewer({ connectionId: other.connectionId, key: other.key, authorization });

      const exit = yield* Effect.exit(requireViewerSession({ connectionId, key, authorization }));

      expect(exit).toStrictEqual(Exit.void);
    }).pipe(Effect.provide(ViewAuthServerLayer)),
  );
});
