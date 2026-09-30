import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { json } from "@sveltejs/kit";
import { Effect, Schema } from "effect";
import { runShared } from "$lib/server/runtime";
import { readViewerCall } from "$lib/server/viewer";
import { ViewerCallWire } from "$lib/workspaceBanner/viewerCallWire";

export const config = { isr: false } satisfies Config;

const VIEWER_RESPONSE_HEADERS = { "cache-control": "private, no-store", vary: "cookie" };

export const GET: RequestHandler = async ({ params, request }) =>
  json(
    await runShared(
      readViewerCall({
        surface: params.surface,
        token: params.token,
        cookieHeader: request.headers.get("cookie"),
      }).pipe(Effect.flatMap(Schema.encode(ViewerCallWire)), Effect.orDie),
    ),
    { headers: VIEWER_RESPONSE_HEADERS },
  );
