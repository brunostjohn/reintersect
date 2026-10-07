import type { ConnectViewTarget } from "#connect/viewContext";
import { mintConnectToken } from "@reintersect/effect/utils";
import { Effect } from "effect";
import { putOneTime } from "#connect/oneTimeStore";
import { viewerAuthorizeUrl } from "./identify";
import { viewerSignInRedirect } from "./redirect";
import { consumeSignInBudget, openSignInLink } from "./signInLink";
import { formatViewSignInState, viewSignInStateStore } from "./signInStore";

export interface BeginViewerSignInOptions extends ConnectViewTarget {
  readonly binding: string;
}

export const beginViewerSignIn = Effect.fn("connect.viewAuth.begin")(function* ({
  connectionId,
  key,
  binding,
}: BeginViewerSignInOptions) {
  const { chatPeer } = yield* openSignInLink({ connectionId, key });

  yield* consumeSignInBudget({ connectionId, key, step: "begin" });

  const { provider } = chatPeer;
  const nonce = mintConnectToken();
  const id = yield* putOneTime({
    store: viewSignInStateStore,
    value: { connectionId, key, provider, nonce, binding },
  });

  const notConfigured = (failure: { readonly _tag: string }) =>
    Effect.logWarning("Viewer sign-in is not configured", {
      provider,
      causeTag: failure._tag,
    }).pipe(Effect.as(viewerSignInRedirect({ connectionId, key, outcome: { result: "failed" } })));

  const redirectUrl = yield* viewerAuthorizeUrl({
    provider,
    nonce,
    state: formatViewSignInState({ id, connectionId, key }),
  }).pipe(
    Effect.catchTags({ SlackApiError: notConfigured, DiscordNotConfiguredError: notConfigured }),
  );

  return { redirectUrl };
});
