import type {
  BoardCardDisplay,
  ChatEntry,
  ChatViewProps,
  PaneDisplay,
  ShellDisplay,
} from "$lib/components/replica/types";
import type { StoryMessage, StoryPhase } from "$lib/story/types";
import { composerPlaceholder } from "$lib/components/replica/base/chrome";
import { dayEntry, messageEntry } from "$lib/components/replica/chat/entries";
import { dataHistory } from "$lib/story/data-history";
import {
  BOARD,
  CONVERSATIONS,
  DAY_LABELS,
  NUDGE,
  PRODUCT_MESSAGES,
  SENT_BOARD_CARD,
  SENT_MESSAGES,
  WHY_WAITING_ON_LEO,
  WHY_WAITING_ON_SAM,
} from "$lib/story/fixtures";

export interface ShellState {
  id: string;
  label: string;
  shell: ShellDisplay;
  chat: Omit<ChatViewProps, "compact">;
  board?: readonly BoardCardDisplay[];
  boardScroll?: number;
  pane?: PaneDisplay;
}

interface TaggedOptions {
  message: StoryMessage;
  phase?: StoryPhase;
  grouped?: boolean;
}

const tagged = ({ message, phase = "discussing", grouped = false }: TaggedOptions) =>
  messageEntry({ message, display: { grouped, tag: { progress: 1, phase } } });

const PRODUCT_COMPOSER = {
  placeholder: composerPlaceholder("Product"),
  text: "",
  sendPress: 0,
} as const;

const PRODUCT_SHELL: ShellDisplay = { circle: "product", lens: "chat", lensProgress: 1 };

const HERO_ENTRIES: readonly ChatEntry[] = [
  dayEntry({ id: "day-yesterday", label: DAY_LABELS.yesterday }),
  tagged({ message: PRODUCT_MESSAGES.watched }),
  messageEntry({ message: PRODUCT_MESSAGES.sevenSteps, display: { grouped: true } }),
  tagged({ message: PRODUCT_MESSAGES.intercomTimeout }),
  tagged({ message: PRODUCT_MESSAGES.alertsBringBack }),
  messageEntry({
    message: PRODUCT_MESSAGES.lunch,
    display: {
      grouped: true,
      reactions: [{ emoji: "🙋", count: 2, progress: 1, reacted: true }],
    },
  }),
  tagged({ message: PRODUCT_MESSAGES.smallerPages }),
];

const BOARD_CARDS: readonly BoardCardDisplay[] = BOARD.map((card) => ({ card, progress: 1 }));

const KNOWS_ENTRIES: readonly ChatEntry[] = [
  ...HERO_ENTRIES,
  messageEntry({
    message: PRODUCT_MESSAGES.whichSteps,
    display: {
      tag: { progress: 1, phase: "discussing" },
      hint: { progress: 1, highlight: 0 },
      reactions: [{ emoji: "👀", count: 1, progress: 1 }],
    },
  }),
];

const WAITING_ENTRIES: readonly ChatEntry[] = [
  ...KNOWS_ENTRIES,
  tagged({ message: PRODUCT_MESSAGES.stillCurrent, phase: "waiting", grouped: true }),
];

const CATCH_UP_ENTRIES: readonly ChatEntry[] = [
  ...WAITING_ENTRIES,
  dayEntry({ id: "day-today", label: DAY_LABELS.today }),
  tagged({ message: PRODUCT_MESSAGES.pulledTuesday }),
];

const DECISION_ENTRIES: readonly ChatEntry[] = [
  dayEntry({ id: "day-today", label: DAY_LABELS.today }),
  tagged({ message: PRODUCT_MESSAGES.pulledTuesday, phase: "agreed" }),
  tagged({ message: PRODUCT_MESSAGES.thenThree, phase: "agreed" }),
  tagged({ message: PRODUCT_MESSAGES.worksForMe, phase: "agreed" }),
];

const AGENT_ENTRIES: readonly ChatEntry[] = [
  dayEntry({ id: "day-today", label: DAY_LABELS.today }),
  tagged({ message: PRODUCT_MESSAGES.thenThree, phase: "done" }),
  tagged({ message: PRODUCT_MESSAGES.worksForMe, phase: "done" }),
  tagged({ message: PRODUCT_MESSAGES.cutIt, phase: "done" }),
  messageEntry({
    message: PRODUCT_MESSAGES.onIt,
    display: {
      tag: { progress: 1, phase: "done" },
      run: { status: "done", elapsed: "6m", beam: 0 },
    },
  }),
  messageEntry({
    message: PRODUCT_MESSAGES.done,
    display: { tag: { progress: 1, phase: "done" }, pullRequest: { progress: 1 } },
  }),
];

const REMEMBERS_ENTRIES: readonly ChatEntry[] = [
  dayEntry({ id: "day-today", label: DAY_LABELS.today }),
  tagged({ message: PRODUCT_MESSAGES.whyThree, phase: "done" }),
  messageEntry({
    message: PRODUCT_MESSAGES.because,
    display: {
      tag: { progress: 1, phase: "done" },
      referenceHover: { reference: "decision", progress: 1 },
    },
  }),
];

export const SHELL_STATES: readonly ShellState[] = [
  {
    id: "hero-chat",
    label: "Hero: Product chat, settled",
    shell: { ...PRODUCT_SHELL, unread: { general: 2 } },
    chat: { entries: HERO_ENTRIES, composer: PRODUCT_COMPOSER, elapsedMs: 0 },
    board: BOARD_CARDS,
  },
  {
    id: "hero-preview",
    label: "Hero: tag hover preview",
    shell: PRODUCT_SHELL,
    chat: {
      entries: HERO_ENTRIES,
      composer: PRODUCT_COMPOSER,
      elapsedMs: 0,
      focus: {
        mode: "preview",
        messageIds: ["m-watched", "m-seven-steps", "m-alerts-bring-back"],
        progress: 1,
      },
    },
  },
  {
    id: "hero-lens",
    label: "Hero: lens crossfade at 0.5",
    shell: { ...PRODUCT_SHELL, lens: "board", lensProgress: 0.5 },
    chat: { entries: HERO_ENTRIES, composer: PRODUCT_COMPOSER, elapsedMs: 0 },
    board: BOARD_CARDS,
  },
  {
    id: "hero-board",
    label: "Hero: Board, lanes scrolled to the end",
    shell: { ...PRODUCT_SHELL, lens: "board" },
    chat: { entries: HERO_ENTRIES, composer: PRODUCT_COMPOSER, elapsedMs: 0 },
    board: [...BOARD_CARDS, { card: SENT_BOARD_CARD, progress: 1 }],
    boardScroll: 1,
  },
  {
    id: "hero-send",
    label: "Hero: typing into the composer, send pressed",
    shell: PRODUCT_SHELL,
    chat: {
      entries: HERO_ENTRIES,
      composer: {
        placeholder: composerPlaceholder("Product"),
        text: "@Leo can the new card be ready by friday?",
        sendPress: 0.5,
      },
      elapsedMs: 0,
    },
  },
  {
    id: "knows-hint",
    label: "Scene 1: the hint under Maya's question",
    shell: PRODUCT_SHELL,
    chat: { entries: KNOWS_ENTRIES, composer: PRODUCT_COMPOSER, elapsedMs: 0 },
  },
  {
    id: "knows-data",
    label: "Scene 1: Data, Sam's message flashing",
    shell: { circle: "data", lens: "chat", lensProgress: 1 },
    chat: {
      entries: dataHistory(0.7).full,
      composer: { placeholder: composerPlaceholder("Data"), text: "", sendPress: 0 },
      elapsedMs: 0,
    },
  },
  {
    id: "waiting-why",
    label: "Scene 2: Waiting on Sam, Why popover",
    shell: PRODUCT_SHELL,
    chat: {
      entries: WAITING_ENTRIES,
      composer: PRODUCT_COMPOSER,
      elapsedMs: 0,
      why: { why: WHY_WAITING_ON_SAM, progress: 1 },
    },
  },
  {
    id: "waiting-catch-up",
    label: "Scene 2: Sam's view, catch-up chip pressed",
    shell: { ...PRODUCT_SHELL, viewer: "sam", waitingOnYou: 1 },
    chat: {
      entries: CATCH_UP_ENTRIES,
      composer: PRODUCT_COMPOSER,
      elapsedMs: 0,
      viewer: "sam",
      catchUp: { progress: 1, pressed: "waitingOnYou" },
      focus: {
        mode: "focus",
        messageIds: ["m-which-steps", "m-still-current"],
        progress: 1,
      },
    },
  },
  {
    id: "decision-nudge",
    label: "Scene 3: the Agreed nudge above the composer",
    shell: PRODUCT_SHELL,
    chat: {
      entries: DECISION_ENTRIES,
      composer: PRODUCT_COMPOSER,
      elapsedMs: 900,
      nudge: { nudge: NUDGE, progress: 1, phase: "offer" },
    },
  },
  {
    id: "decision-pane",
    label: "Scene 3: the pane open beside the chat",
    shell: { ...PRODUCT_SHELL, paneProgress: 1 },
    chat: { entries: DECISION_ENTRIES, composer: PRODUCT_COMPOSER, elapsedMs: 0 },
    pane: {
      conversation: CONVERSATIONS.checklist,
      phase: "decided",
      progress: 1,
      decision: { progress: 1, expanded: 0, provenance: 0 },
    },
  },
  {
    id: "agent-done",
    label: "Scene 4: run card settled, PR reference",
    shell: PRODUCT_SHELL,
    chat: { entries: AGENT_ENTRIES, composer: PRODUCT_COMPOSER, elapsedMs: 0 },
  },
  {
    id: "remembers",
    label: "Scene 5: Priya's question and the cited reply",
    shell: PRODUCT_SHELL,
    chat: { entries: REMEMBERS_ENTRIES, composer: PRODUCT_COMPOSER, elapsedMs: 0 },
  },
  {
    id: "hero-send-why",
    label: "Hero send: Waiting on Leo, Why on a header tag",
    shell: PRODUCT_SHELL,
    chat: {
      entries: [...HERO_ENTRIES, tagged({ message: SENT_MESSAGES.waiting, phase: "waiting" })],
      composer: PRODUCT_COMPOSER,
      elapsedMs: 0,
      why: { why: WHY_WAITING_ON_LEO, progress: 1 },
    },
  },
  {
    id: "motion-arriving",
    label: "Mid motion: a row arriving, its tag resolving, a reaction landing",
    shell: PRODUCT_SHELL,
    chat: {
      entries: [
        ...HERO_ENTRIES.slice(0, -2),
        messageEntry({
          message: PRODUCT_MESSAGES.lunch,
          display: {
            grouped: true,
            reactions: [{ emoji: "🙋", count: 2, progress: 0.5, reacted: true }],
          },
        }),
        messageEntry({
          message: PRODUCT_MESSAGES.smallerPages,
          display: { progress: 0.5, tag: { progress: 0.4, phase: "discussing" } },
        }),
      ],
      composer: PRODUCT_COMPOSER,
      elapsedMs: 0,
    },
  },
  {
    id: "motion-catch-up",
    label: "Mid motion: catch-up strip and Today arriving, focus dimming at half",
    shell: { ...PRODUCT_SHELL, viewer: "sam", waitingOnYou: 1 },
    chat: {
      entries: [
        ...WAITING_ENTRIES,
        dayEntry({ id: "day-today", label: DAY_LABELS.today, progress: 0.5 }),
      ],
      composer: PRODUCT_COMPOSER,
      elapsedMs: 0,
      viewer: "sam",
      catchUp: { progress: 0.5, pressed: null },
      focus: {
        mode: "focus",
        messageIds: ["m-which-steps", "m-still-current"],
        progress: 0.5,
      },
    },
  },
  {
    id: "motion-board-card",
    label: "Mid motion: the new Discussing card arriving",
    shell: { ...PRODUCT_SHELL, lens: "board" },
    chat: { entries: HERO_ENTRIES, composer: PRODUCT_COMPOSER, elapsedMs: 0 },
    board: [...BOARD_CARDS, { card: SENT_BOARD_CARD, progress: 0.5 }],
  },
  {
    id: "motion-nudge-writing",
    label: "Mid motion: the nudge writing the decision",
    shell: PRODUCT_SHELL,
    chat: {
      entries: DECISION_ENTRIES,
      composer: PRODUCT_COMPOSER,
      elapsedMs: 1300,
      nudge: { nudge: NUDGE, progress: 1, phase: "writing", writingProgress: 0.6 },
    },
  },
  {
    id: "motion-pane-opening",
    label: "Mid motion: the pane opening",
    shell: { ...PRODUCT_SHELL, paneProgress: 0.5 },
    chat: { entries: DECISION_ENTRIES, composer: PRODUCT_COMPOSER, elapsedMs: 0 },
    pane: {
      conversation: CONVERSATIONS.checklist,
      phase: "decided",
      progress: 0.5,
      decision: null,
    },
  },
];
