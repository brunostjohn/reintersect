import type { ViewerGateOutcome } from "@reintersect/connect-svelte/types";
import type { ConnectViewGateOutcome } from "@reintersect/effect/schema/connectView";
import type { ConnectViewPathOptions } from "@reintersect/effect/schema/permalinkUrls";
import type { Cookies } from "@sveltejs/kit";
import type { SharedConnectUnavailableError } from "$lib/server/connectApi";
import {
  CONNECT_START_FAILURE_PARAM,
  CONNECT_START_INVITE_PARAM,
  type ViewerStartFailure,
} from "@reintersect/connect-svelte/start";
import {
  CONNECT_VIEW_GATE_PARAM,
  CONNECT_VIEW_HANDOFF_PARAM,
  connectViewAuthPath,
} from "@reintersect/effect/schema/connectView";
import { connectViewPath } from "@reintersect/effect/schema/permalinkUrls";
import { Effect, Match, Option } from "effect";
import { authGateOutcome } from "$lib/connectViewer/gate";
import { connectStartUrl } from "$lib/connectViewer/links";
import { sharedDashboardOrigin } from "$lib/server/deployment";
import {
  readConnectViewGate,
  redeemConnectViewHandoff,
  SharedConnectSignInRequiredError,
  signOutConnectView,
  startConnectViewConversion,
} from "./api";
import {
  clearViewerCookie,
  readViewerNotMember,
  readViewerToken,
  takeViewerReturn,
  takeViewerSignInBinding,
  writeViewerCookie,
  writeViewerNotMember,
} from "./cookie";

const FAILED_OUTCOME: ViewerGateOutcome = { kind: "failed" };

export interface ViewerAuthRequest {
  readonly cookies: Cookies;
  readonly view: ConnectViewPathOptions;
}

export interface ViewerHandoffOptions extends ViewerAuthRequest {
  readonly handoff: string;
}

const NOT_MEMBER: ConnectViewGateOutcome = "not_member";

const notMemberPath = (view: ConnectViewPathOptions) =>
  `${connectViewAuthPath(view)}?${new URLSearchParams({ [CONNECT_VIEW_GATE_PARAM]: NOT_MEMBER })}`;

export const redeemViewerHandoff = Effect.fn("shared.connect.viewer.redeem")(
  function* ({ cookies, view, handoff }: ViewerHandoffOptions) {
    const { connectionId } = view;
    const binding = yield* Option.match(takeViewerSignInBinding({ cookies, connectionId }), {
      onNone: () => Effect.fail(new SharedConnectSignInRequiredError()),
      onSome: Effect.succeed,
    });

    return yield* redeemConnectViewHandoff({ handoff, binding }).pipe(
      Effect.flatMap((session) =>
        Effect.sync(() => {
          writeViewerCookie({ cookies, connectionId, session });

          return Option.getOrElse(takeViewerReturn(cookies, view), () => connectViewPath(view));
        }),
      ),
      Effect.catchTag("SharedConnectNotOnRosterError", ({ displayName }) =>
        Effect.sync(() => {
          writeViewerNotMember({ cookies, connectionId, displayName });

          return notMemberPath(view);
        }),
      ),
      Effect.map(Option.some),
    );
  },
  Effect.tapErrorTag("SharedConnectUnavailableError", ({ reason }) =>
    Effect.logWarning("Connect viewer sign-in handoff did not reach the backend").pipe(
      Effect.annotateLogs({ reason }),
    ),
  ),
  Effect.catchTags({
    SharedConnectSignInRequiredError: () => Effect.succeedNone,
    SharedConnectLinkInvalidError: () => Effect.succeedNone,
    SharedConnectUnavailableError: () => Effect.succeedNone,
  }),
);

export interface ViewerAuthPageOptions extends ViewerAuthRequest {
  readonly searchParams: URLSearchParams;
}

export const viewerAuthPage = Effect.fn("shared.connect.viewer.authPage")(function* ({
  cookies,
  view,
  searchParams,
}: ViewerAuthPageOptions) {
  const outcome = searchParams.has(CONNECT_VIEW_HANDOFF_PARAM)
    ? FAILED_OUTCOME
    : authGateOutcome(
        searchParams,
        readViewerNotMember({ cookies, connectionId: view.connectionId }),
      );

  return yield* readConnectViewGate({ ...view, purpose: "page" }).pipe(
    Effect.map((gate) => ({ outcome, gate, failure: null })),
    Effect.catchTags({
      SharedConnectLinkInvalidError: () =>
        Effect.succeed({ outcome, gate: null, failure: "invalid" as const }),
      SharedConnectUnavailableError: () =>
        Effect.succeed({ outcome, gate: null, failure: "failed" as const }),
    }),
  );
});

export const signOutViewer = Effect.fn("shared.connect.viewer.signOutRoute")(function* ({
  cookies,
  view,
}: ViewerAuthRequest) {
  const token = readViewerToken(cookies, view.connectionId);

  yield* Effect.transposeMapOption(token, (bearer) =>
    signOutConnectView({ view, token: bearer }).pipe(
      Effect.catchTags({
        SharedConnectLinkInvalidError: () => Effect.void,
        SharedConnectUnavailableError: ({ reason }) =>
          Effect.logWarning("Connect viewer sign-out did not reach the backend").pipe(
            Effect.annotateLogs({ reason }),
          ),
      }),
    ),
  );

  clearViewerCookie(cookies, view.connectionId);

  return connectViewPath(view);
});

const withParam = (base: string, name: string, value: string) =>
  `${base}?${new URLSearchParams({ [name]: value })}`;

const unavailableFailure = Match.type<SharedConnectUnavailableError["reason"]>().pipe(
  Match.withReturnType<ViewerStartFailure>(),
  Match.when("rateLimited", () => "rate_limited"),
  Match.orElse(() => "failed"),
);

export const viewerStartRedirect = Effect.fn("shared.connect.viewer.startRoute")(function* ({
  cookies,
  view,
}: ViewerAuthRequest) {
  const dashboardOrigin = yield* Effect.orDie(sharedDashboardOrigin);

  const home = connectViewPath(view);
  const start = connectStartUrl({ ...view, dashboardOrigin });
  const startFailed = (failure: ViewerStartFailure) =>
    Effect.succeed(withParam(start, CONNECT_START_FAILURE_PARAM, failure));

  return yield* Option.match(readViewerToken(cookies, view.connectionId), {
    onNone: () => Effect.succeed(home),
    onSome: (token) =>
      startConnectViewConversion({ view, token }).pipe(
        Effect.map(({ inviteToken }) => withParam(start, CONNECT_START_INVITE_PARAM, inviteToken)),
        Effect.catchTags({
          SharedConnectSignInRequiredError: () => Effect.succeed(home),
          SharedConnectLinkInvalidError: () => Effect.succeed(home),
          ConnectConversionUnavailableError: () => startFailed("ended"),
          SharedConnectUnavailableError: ({ reason }) => startFailed(unavailableFailure(reason)),
        }),
      ),
  });
});
