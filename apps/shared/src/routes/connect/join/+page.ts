import type { Config } from "@sveltejs/adapter-vercel";
import type { PageLoad } from "./$types";
import { parseSlackOutcome } from "@reintersect/connect-svelte/join";
import { Option } from "effect";
import { joinLandingStatus, joinPageHeaders } from "$lib/connectJoin/status";

export const config = { isr: false } satisfies Config;

export const load: PageLoad = ({ url, setHeaders }) => {
  const slackTimedOut = Option.isSome(parseSlackOutcome(url.searchParams.get("slack")));

  setHeaders(joinPageHeaders(joinLandingStatus(slackTimedOut)));

  return { slackTimedOut };
};
