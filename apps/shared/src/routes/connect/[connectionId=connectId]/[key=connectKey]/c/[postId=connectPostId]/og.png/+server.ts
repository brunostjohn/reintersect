import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { connectReplyParam } from "$lib/connectOg";
import { connectConversationOgResponse } from "$lib/server/connectOgResponses";
import { runShared } from "$lib/server/runtime";

export const config = { isr: false } satisfies Config;

export const GET: RequestHandler = ({ params, url }) =>
  runShared(
    connectConversationOgResponse({ ...params, replyId: connectReplyParam(url.searchParams) }),
  );
