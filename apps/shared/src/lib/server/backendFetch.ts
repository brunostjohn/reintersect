import { Effect } from "effect";
import { BACKEND_PROXY_PATH } from "$lib/serviceOrigins";
import { sharedBackendUrl } from "./deployment";

interface InternalBackendRequestOptions {
  readonly request: Request;
  readonly origin: string;
}

export const internalBackendRequest = Effect.fn("shared.backendFetch.route")(function* ({
  request,
  origin,
}: InternalBackendRequestOptions) {
  const url = new URL(request.url);

  if (url.origin !== origin || !url.pathname.startsWith(`${BACKEND_PROXY_PATH}/`)) return request;

  const backendUrl = yield* Effect.orDie(sharedBackendUrl);
  const path = url.pathname.slice(BACKEND_PROXY_PATH.length);

  return new Request(`${backendUrl.replace(/\/+$/u, "")}${path}${url.search}`, request);
});
