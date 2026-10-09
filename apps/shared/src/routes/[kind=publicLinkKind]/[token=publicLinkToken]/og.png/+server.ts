import type { RequestHandler } from "./$types";
import { Effect } from "effect";
import { SHARED_OG_ISR_CONFIG, withOgBrowserCache } from "$lib/server/isr";
import { publicLinkOgResponse } from "$lib/server/publicLinkOg";
import { runShared } from "$lib/server/runtime";

export const config = SHARED_OG_ISR_CONFIG;

export const GET: RequestHandler = ({ params }) =>
  runShared(
    publicLinkOgResponse({ segment: params.kind, token: params.token }).pipe(
      Effect.map(withOgBrowserCache),
    ),
  );
