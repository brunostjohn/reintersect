import { AGENT_CONVERSATIONS_URL, FRENS_FEED_URL } from "$e2e/fixtures/virtualLists";

export interface MigratedSurface {
  name: string;
  url: string;
}

/**
 * Surfaces that scroll the app shell (`#main-content`) and are entered at the start. Every spec
 * driven by this list parks and scrolls `#main-content` directly, so a surface that owns its own
 * scroller cannot be added here — the scroll writes would land on the wrong element and the
 * assertions would pass without exercising anything. The DM thread and the agent conversation are
 * both own-scroller, end-anchored surfaces and are covered by their own specs instead.
 */
export const MIGRATED_SURFACES: readonly MigratedSurface[] = [
  { name: "notifications", url: "/" },
  { name: "circle feed", url: FRENS_FEED_URL },
  { name: "agent conversations", url: AGENT_CONVERSATIONS_URL },
];
