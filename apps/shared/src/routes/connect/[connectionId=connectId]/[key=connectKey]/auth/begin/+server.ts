import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { connectViewSignInUrl } from "@reintersect/effect/schema/connectView";
import { redirect } from "@sveltejs/kit";
import { Option } from "effect";
import { CONNECT_VIEWER_RETURN_PARAM } from "$lib/connectViewer/links";
import { startViewerSignIn, viewerReturnPath, writeViewerReturn } from "$lib/server/connectViewer";
import { backendUrlFor } from "$lib/serviceOrigins";

export const config = { isr: false } satisfies Config;

export const GET: RequestHandler = ({ cookies, params, url }) => {
  const view = { connectionId: params.connectionId, key: params.key };
  const returnTo = viewerReturnPath({
    view,
    candidate: url.searchParams.get(CONNECT_VIEWER_RETURN_PARAM),
  });

  if (Option.isSome(returnTo)) writeViewerReturn({ cookies, view, path: returnTo.value });

  const binding = startViewerSignIn({ cookies, connectionId: view.connectionId });

  redirect(303, connectViewSignInUrl({ backendUrl: backendUrlFor(url), ...view, binding }));
};
