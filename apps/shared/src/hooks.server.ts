import type { Handle, HandleFetch } from "@sveltejs/kit";
import { internalBackendRequest } from "$lib/server/backendFetch";
import { withSharedHeaders } from "$lib/server/headers";
import { runShared } from "$lib/server/runtime";
import { lazySharedViewer } from "$lib/server/viewer";
import { isProxiedStackRequest, publicOrigin } from "$lib/serviceOrigins";

export const handle: Handle = async ({ event, resolve }) => {
  if (isProxiedStackRequest(event.url)) event.url.protocol = "https:";

  event.locals.viewer = lazySharedViewer(event.request.headers.get("cookie"));

  return withSharedHeaders(await resolve(event), event.url.pathname);
};

export const handleFetch: HandleFetch = async ({ event, request, fetch }) =>
  fetch(await runShared(internalBackendRequest({ request, origin: publicOrigin(event.url) })));
