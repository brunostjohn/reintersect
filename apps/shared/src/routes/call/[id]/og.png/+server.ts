import type { RequestHandler } from "./$types";
import { Effect } from "effect";
import { SHARED_OG_ISR_CONFIG, withOgBrowserCache } from "$lib/server/isr";
import { recapOgResponse } from "$lib/server/recapOg";
import { runShared } from "$lib/server/runtime";

export const config = SHARED_OG_ISR_CONFIG;

export const GET: RequestHandler = ({ params }) =>
  runShared(recapOgResponse(params.id).pipe(Effect.map(withOgBrowserCache)));
