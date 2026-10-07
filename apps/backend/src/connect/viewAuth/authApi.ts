import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { Effect } from "effect";
import { Api } from "#api";
import { serviceUnavailable } from "#connect/serviceUnavailable";
import { beginViewerSignIn } from "./begin";
import { completeViewerSignIn } from "./callback";
import { loadViewGate } from "./gate";
import { signOutViewer } from "./session";
import { redeemViewHandoff } from "./signInStore";

const signInUnavailable = serviceUnavailable("Viewer sign-in is unavailable");

const redirect = ({ redirectUrl }: { readonly redirectUrl: string }) =>
  HttpServerResponse.redirect(redirectUrl, { status: 302 });

export const ConnectViewAuthApiLive = HttpApiBuilder.group(Api, "ConnectViewAuth", (handlers) =>
  handlers
    .handle("gate", ({ path, urlParams: { purpose } }) => loadViewGate({ ...path, purpose }))
    .handle("beginSignIn", ({ path, urlParams: { binding } }) =>
      beginViewerSignIn({ ...path, binding }).pipe(
        Effect.map(redirect),
        Effect.catchTag("RedisError", signInUnavailable),
      ),
    )
    .handle("completeSignIn", ({ path: { provider }, urlParams }) =>
      completeViewerSignIn({ provider, ...urlParams }).pipe(Effect.map(redirect)),
    )
    .handle("redeemHandoff", ({ payload }) =>
      redeemViewHandoff(payload).pipe(Effect.catchTag("RedisError", signInUnavailable)),
    )
    .handle("signOut", ({ path, request }) =>
      signOutViewer({ ...path, authorization: request.headers.authorization }),
    ),
);
