import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { proxyConnectView, readViewerToken } from "$lib/server/connectViewer";
import { runShared } from "$lib/server/runtime";

export const config = { isr: false } satisfies Config;

export const GET: RequestHandler = ({ cookies, params, url }) =>
  runShared(
    proxyConnectView({
      view: { connectionId: params.connectionId, key: params.key },
      path: params.path,
      token: readViewerToken(cookies, params.connectionId),
      request: { method: "GET", search: url.search },
    }),
  );

export const POST: RequestHandler = async ({ cookies, params, request }) =>
  runShared(
    proxyConnectView({
      view: { connectionId: params.connectionId, key: params.key },
      path: params.path,
      token: readViewerToken(cookies, params.connectionId),
      request: { method: "POST", body: await request.text() },
    }),
  );
