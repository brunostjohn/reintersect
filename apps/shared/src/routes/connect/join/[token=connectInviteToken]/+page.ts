import type { Config } from "@sveltejs/adapter-vercel";
import type { PageLoad } from "./$types";
import { joinInviteQuery, parseChatOutcome } from "@reintersect/connect-svelte/join";
import { Option } from "effect";
import { joinInviteStatus, joinPageHeaders } from "$lib/connectJoin/status";
import { backendUrlFor } from "$lib/serviceOrigins";

export const config = { isr: false } satisfies Config;

export const load: PageLoad = async ({ fetch, parent, params, url, setHeaders }) => {
  const { queryClient } = await parent();

  const { token } = params;
  const backendUrl = backendUrlFor(url);
  const state = await queryClient.fetchQuery(joinInviteQuery({ backendUrl, fetch, token }));

  setHeaders(joinPageHeaders(joinInviteStatus(state)));

  return {
    backendUrl,
    token,
    slackOutcome: Option.getOrNull(parseChatOutcome(url.searchParams.get("slack"))),
    discordOutcome: Option.getOrNull(parseChatOutcome(url.searchParams.get("discord"))),
  };
};
