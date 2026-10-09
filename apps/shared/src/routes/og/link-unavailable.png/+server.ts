import type { RequestHandler } from "./$types";
import { Effect } from "effect";
import { errorOgResponse } from "$lib/server/errorOg";

export const prerender = true;

export const GET: RequestHandler = () => Effect.runPromise(errorOgResponse("linkUnavailable"));
