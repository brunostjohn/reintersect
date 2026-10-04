import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { connectInviteOgResponse } from "$lib/server/connectOgResponses";
import { runShared } from "$lib/server/runtime";

export const config = { isr: false } satisfies Config;

export const GET: RequestHandler = ({ params }) => runShared(connectInviteOgResponse(params.token));
