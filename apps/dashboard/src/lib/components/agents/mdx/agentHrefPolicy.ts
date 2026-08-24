import { isAllowedAgentHref } from "@reintersect/background-jobs/ai/markdown";
import { DASHBOARD_URL } from "$lib/constants";

const dashboardUrl = new URL(DASHBOARD_URL);
const allowedHttpOrigin = dashboardUrl.protocol === "http:" ? dashboardUrl.origin : undefined;

export const AGENT_LINK_PREFIXES = allowedHttpOrigin
  ? [allowedHttpOrigin, "https://", "mailto:"]
  : ["https://", "mailto:"];

export const isAllowedAgentLink = (href: string) => isAllowedAgentHref(href, { allowedHttpOrigin });
