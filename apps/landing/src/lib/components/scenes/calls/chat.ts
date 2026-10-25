import type { ChatEntry } from "$lib/components/replica/types";
import type { ChatHistory } from "$lib/components/scenes/decision/types";
import type { ChecklistPhase } from "./types";
import { TODAY_ENTRY, taggedEntry } from "$lib/components/scenes/decision/product-chat";
import { PRODUCT_MESSAGES } from "$lib/story/fixtures";
import { HERO_HISTORY } from "$lib/story/hero-history";

const callsHistory = (phase: ChecklistPhase): ChatHistory => {
  const today: readonly ChatEntry[] = [
    TODAY_ENTRY,
    taggedEntry({ message: PRODUCT_MESSAGES.whyThree, phase }),
    taggedEntry({ message: PRODUCT_MESSAGES.because, phase }),
  ];

  return { full: [...HERO_HISTORY, ...today], recent: [...HERO_HISTORY.slice(-3), ...today] };
};

export const CALLS_HISTORY: Record<ChecklistPhase, ChatHistory> = {
  done: callsHistory("done"),
  agreed: callsHistory("agreed"),
};
