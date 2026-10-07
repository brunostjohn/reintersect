import type { Config } from "@sveltejs/adapter-vercel";
import type { PageLoad } from "./$types";
import { parseChatOutcome } from "@reintersect/connect-svelte/join";
import { Option } from "effect";
import { joinLandingStatus, joinPageHeaders } from "$lib/connectJoin/status";

export const config = { isr: false } satisfies Config;

const timedOutProvider = (url: URL) => {
  if (Option.isSome(parseChatOutcome(url.searchParams.get("slack")))) return "slack";
  if (Option.isSome(parseChatOutcome(url.searchParams.get("discord")))) return "discord";

  return null;
};

export const load: PageLoad = ({ url, setHeaders }) => {
  const timedOut = timedOutProvider(url);

  setHeaders(joinPageHeaders(joinLandingStatus(timedOut !== null)));

  return { timedOut };
};
