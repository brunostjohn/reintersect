import type { ChatEntry } from "$lib/components/replica/types";
import type { ChatHistory } from "$lib/components/scenes/decision/types";
import type { StoryPhase } from "$lib/story/types";
import { dayEntry, messageEntry } from "$lib/components/replica/chat/entries";
import { taggedEntry } from "$lib/components/scenes/decision/product-chat";
import { DAY_LABELS, PRODUCT_MESSAGES } from "$lib/story/fixtures";
import { HERO_HISTORY, reactionDisplays } from "$lib/story/hero-history";

const yesterdayEntries = (phase: StoryPhase): readonly ChatEntry[] => [
  dayEntry({ id: "day-yesterday", label: DAY_LABELS.yesterday }),
  taggedEntry({ message: PRODUCT_MESSAGES.watched, phase }),
  messageEntry({ message: PRODUCT_MESSAGES.sevenSteps, display: { grouped: true } }),
  taggedEntry({ message: PRODUCT_MESSAGES.intercomTimeout, phase: "discussing" }),
  taggedEntry({ message: PRODUCT_MESSAGES.alertsBringBack, phase }),
  messageEntry({
    message: PRODUCT_MESSAGES.lunch,
    display: { grouped: true, reactions: reactionDisplays(PRODUCT_MESSAGES.lunch.reactions) },
  }),
  taggedEntry({ message: PRODUCT_MESSAGES.smallerPages, phase: "discussing" }),
];

export const productHistory = (phase: StoryPhase): ChatHistory => {
  const yesterday = yesterdayEntries(phase);

  return { full: [...HERO_HISTORY, ...yesterday], recent: yesterday };
};

interface QuestionEntryOptions {
  phase: StoryPhase;
  progress: number;
  tag: number;
  hint: number;
  hintHighlight?: number;
  reaction: number;
}

export const questionEntry = ({
  phase,
  progress,
  tag,
  hint,
  hintHighlight = 0,
  reaction,
}: QuestionEntryOptions) =>
  messageEntry({
    message: PRODUCT_MESSAGES.whichSteps,
    display: {
      progress,
      tag: { progress: tag, phase },
      hint: hint > 0 ? { progress: hint, highlight: hintHighlight } : null,
      reactions: reactionDisplays(PRODUCT_MESSAGES.whichSteps.reactions, reaction),
    },
  });
