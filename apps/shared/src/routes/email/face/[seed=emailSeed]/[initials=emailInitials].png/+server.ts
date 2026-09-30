import type { RequestHandler } from "./$types";
import { Effect } from "effect";
import { emailFaceResponse } from "$lib/server/emailImages";
import { SHARED_OG_ISR_CONFIG } from "$lib/server/isr";

export const config = SHARED_OG_ISR_CONFIG;

export const GET: RequestHandler = ({ params }) => Effect.runPromise(emailFaceResponse(params));
