import type {
  BoardCardDisplay,
  ComposerDisplay,
  ShellDisplay,
} from "$lib/components/replica/types";
import type { StoryMessage } from "$lib/story/types";
import type { HeroLens, TranscriptOptions, TranscriptRow } from "./types";
import { composerPlaceholder } from "$lib/components/replica/base/chrome";
import { dayEntry, messageEntry } from "$lib/components/replica/chat/entries";
import { BOARD, DAY_LABELS, PRODUCT_MESSAGES } from "$lib/story/fixtures";
import { reactionDisplays } from "$lib/story/hero-history";

interface TranscriptLine {
  message: StoryMessage;
  grouped: boolean;
}

const TRANSCRIPT: readonly TranscriptLine[] = [
  { message: PRODUCT_MESSAGES.watched, grouped: false },
  { message: PRODUCT_MESSAGES.sevenSteps, grouped: true },
  { message: PRODUCT_MESSAGES.intercomTimeout, grouped: false },
  { message: PRODUCT_MESSAGES.alertsBringBack, grouped: false },
  { message: PRODUCT_MESSAGES.lunch, grouped: true },
  { message: PRODUCT_MESSAGES.smallerPages, grouped: false },
];

const SETTLED_ROW: TranscriptRow = { arrival: 1, tag: 1 };

const HERO_UNREAD = { general: 2 } as const;

export const HERO_PREVIEW_IDS: readonly string[] = [
  PRODUCT_MESSAGES.watched.id,
  PRODUCT_MESSAGES.sevenSteps.id,
  PRODUCT_MESSAGES.alertsBringBack.id,
];

export const HERO_COMPOSER: ComposerDisplay = {
  placeholder: composerPlaceholder("Product"),
  text: "",
  sendPress: 0,
};

const tagOf = (message: StoryMessage, { tag, hover = 0 }: TranscriptRow) =>
  message.conversation === null ? null : { progress: tag, phase: "discussing" as const, hover };

export const transcriptEntries = ({ rows, reaction }: TranscriptOptions) => [
  dayEntry({
    id: "day-yesterday",
    label: DAY_LABELS.yesterday,
    progress: (rows[0] ?? SETTLED_ROW).arrival,
  }),
  ...TRANSCRIPT.map(({ message, grouped }, index) => {
    const row = rows[index] ?? SETTLED_ROW;

    return messageEntry({
      message,
      display: {
        progress: row.arrival,
        grouped,
        tag: grouped ? null : tagOf(message, row),
        reactions: reactionDisplays(message.reactions, reaction),
      },
    });
  }),
];

export const HERO_BOARD: readonly BoardCardDisplay[] = BOARD.map((card) => ({
  card,
  progress: 1,
}));

export const heroShell = ({ lens, progress }: HeroLens): ShellDisplay => ({
  circle: "product",
  lens,
  lensProgress: progress,
  unread: HERO_UNREAD,
});
