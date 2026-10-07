import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { SignInLink } from "./signInLink";
import type { ViewerSignInOutcome } from "./types";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { ConnectLinkInvalidError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { CONNECT_ROSTER_SYNC_JOB_OPTIONS, isOnRoster } from "@reintersect/effect/services/connect";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Match, Option } from "effect";
import { putOneTime, takeOneTime } from "#connect/oneTimeStore";
import { DbError } from "#errors/index";
import { identifyViewer } from "./identify";
import { viewerSignInRedirect } from "./redirect";
import { createViewerSession } from "./session";
import { consumeSignInBudget, openSignInLink, viewerSubject } from "./signInLink";
import { parseViewSignInState, viewHandoffStore, viewSignInStateStore } from "./signInStore";

const ROSTER_SYNC_KEY_BUCKET = Duration.hours(1);

const FAILED: ViewerSignInOutcome = { result: "failed" };

interface SignInOptions {
  readonly link: SignInLink;
  readonly nonce: string;
  readonly binding: string;
  readonly code: Option.Option<string>;
  readonly error: Option.Option<string>;
}

const signIn = Effect.fn("connect.viewAuth.signIn")(function* ({
  link: { connectionId, linkNonce, chatPeer },
  nonce,
  binding,
  code,
  error,
}: SignInOptions) {
  const schedule = yield* BackgroundJobs;

  if (Option.isSome(error) || Option.isNone(code)) return FAILED;

  const identity = yield* identifyViewer({ provider: chatPeer.provider, code: code.value, nonce });
  const onRoster = yield* isOnRoster({
    peerId: chatPeer.id,
    externalUserId: identity.externalUserId,
  }).pipe(Effect.mapError(() => new DbError({ message: "Failed to check the channel roster" })));

  if (onRoster) {
    const session = yield* createViewerSession({
      connectionId,
      linkNonce,
      peer: chatPeer,
      identity,
    });
    const handoff = yield* putOneTime({
      store: viewHandoffStore,
      value: { binding, outcome: { _tag: "granted", session } },
    });

    return { result: "granted", handoff } satisfies ViewerSignInOutcome;
  }

  if (chatPeer.rosterSyncedAt !== null) {
    const handoff = yield* putOneTime({
      store: viewHandoffStore,
      value: { binding, outcome: { _tag: "not_member", displayName: identity.displayName } },
    });

    return { result: "not_member", handoff } satisfies ViewerSignInOutcome;
  }

  const bucket = Math.floor(
    (yield* Clock.currentTimeMillis) / Duration.toMillis(ROSTER_SYNC_KEY_BUCKET),
  );

  yield* schedule("connect-chat-roster-sync", {
    payload: { peerId: chatPeer.id },
    idempotencyKey: `${chatPeer.id}-gate-${bucket}`,
    ...CONNECT_ROSTER_SYNC_JOB_OPTIONS,
  }).pipe(
    logAndIgnoreFailure({
      label: "Could not schedule the roster sync for a viewer sign-in",
      context: { peerId: chatPeer.id },
    }),
  );

  return { result: "pending" } satisfies ViewerSignInOutcome;
});

export interface CompleteViewerSignInOptions {
  readonly provider: ConnectChatProvider;
  readonly state: Option.Option<string>;
  readonly code: Option.Option<string>;
  readonly error: Option.Option<string>;
}

export const completeViewerSignIn = Effect.fn("connect.viewAuth.complete")(function* ({
  provider,
  state,
  code,
  error,
}: CompleteViewerSignInOptions) {
  const analytics = yield* AnalyticsService;

  const { id, ...target } = yield* Option.flatMap(state, parseViewSignInState).pipe(
    Effect.catchTag("NoSuchElementException", () => new ConnectLinkInvalidError()),
  );
  const link = yield* openSignInLink(target);

  const failed = (failure: { readonly _tag: string }) =>
    Effect.logWarning("Viewer sign-in failed", { provider, causeTag: failure._tag }).pipe(
      Effect.as(FAILED),
    );

  const begun = yield* takeOneTime({ store: viewSignInStateStore, id }).pipe(
    Effect.map((stored) =>
      Option.filter(
        stored,
        (session) =>
          session.connectionId === target.connectionId &&
          session.key === target.key &&
          session.provider === provider &&
          session.provider === link.chatPeer.provider,
      ),
    ),
    Effect.catchTag("RedisError", () => Effect.succeedNone),
  );

  yield* consumeSignInBudget({ ...target, step: "callback" }).pipe(
    Effect.when(() => Option.isSome(begun)),
  );

  const outcome = yield* Option.match(begun, {
    onNone: () => Effect.succeed(FAILED),
    onSome: ({ nonce, binding }) =>
      signIn({ link, nonce, binding, code, error }).pipe(
        Effect.catchTags({
          SlackApiError: failed,
          SlackRateLimitedError: failed,
          SlackTokenInvalidError: failed,
          DiscordRequestError: failed,
          DiscordNotConfiguredError: failed,
          ViewerSignInNonceMismatchError: failed,
          DbError: failed,
          RedisError: failed,
        }),
      ),
  });

  yield* Match.value(outcome.result).pipe(
    Match.when("pending", () => Effect.void),
    Match.orElse((result) =>
      analytics
        .forSubject({ userId: viewerSubject(target), orgId: link.hostOrganizationId })
        .capture("connect_view_signed_in", {
          target_connection_id: target.connectionId,
          provider: link.chatPeer.provider,
          result,
        }),
    ),
  );

  return { redirectUrl: viewerSignInRedirect({ ...target, outcome }) };
});
