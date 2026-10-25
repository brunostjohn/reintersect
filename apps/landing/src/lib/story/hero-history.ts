import type { ChatEntry, ReactionDisplay } from "$lib/components/replica/types";
import type { PersonId, StoryMessage, StoryPhase, StoryReaction } from "./types";
import { dayEntry, messageEntry } from "$lib/components/replica/chat/entries";
import { DEFAULT_VIEWER } from "$lib/components/replica/shell/shell";
import { DAY_LABELS } from "./fixtures";

interface HistoryRowOptions {
  message: StoryMessage;
  phase: StoryPhase;
}

const text = (value: string) => ({ kind: "text", text: value }) as const;
const mention = (label: string) => ({ kind: "mention", label }) as const;
const person = (id: PersonId) => ({ kind: "person", person: id }) as const;

export const HERO_HISTORY_MESSAGES = {
  templates: {
    id: "h-templates",
    circle: "product",
    author: person("maya"),
    time: "10:14 AM",
    body: [
      text(
        "another agency asked for templates today. client report, content calendar, roadmap first?",
      ),
    ],
    conversation: "agencyTemplates",
  },
  templatesYes: {
    id: "h-templates-yes",
    circle: "product",
    author: person("leo"),
    time: "10:16 AM",
    body: [text("yep those three. i'll mock them up this week")],
    conversation: "agencyTemplates",
  },
  welcomeFound: {
    id: "h-welcome-found",
    circle: "product",
    author: person("sam"),
    time: "11:02 AM",
    body: [
      text(
        "found the double welcome email lol. it retries on timeout even when the first one already went out",
      ),
    ],
    conversation: "welcomeEmail",
  },
  welcomeFixed: {
    id: "h-welcome-fixed",
    circle: "product",
    author: person("sam"),
    time: "11:03 AM",
    body: [text("fixed. one email per signup now")],
    conversation: "welcomeEmail",
    reactions: [{ emoji: "🥳", people: ["maya", "leo"] }],
  },
  pricingWording: {
    id: "h-pricing-wording",
    circle: "product",
    author: person("leo"),
    time: "1:15 PM",
    body: [
      mention("@Maya"),
      text(" what's the final wording on the annual plan q? faq can ship as soon as i have it"),
    ],
    conversation: "pricingFaq",
  },
  changelogIdea: {
    id: "h-changelog-idea",
    circle: "product",
    author: person("maya"),
    time: "3:40 PM",
    body: [text("what if we did a changelog every friday? nothing fancy, just what shipped")],
    conversation: "changelog",
  },
  changelogLeo: {
    id: "h-changelog-leo",
    circle: "product",
    author: person("leo"),
    time: "3:41 PM",
    body: [text("yes pls, people ask me what changed like every week")],
    conversation: "changelog",
  },
  changelogSam: {
    id: "h-changelog-sam",
    circle: "product",
    author: person("sam"),
    time: "3:43 PM",
    body: [text("in. maya writes the first one?")],
    conversation: "changelog",
  },
  changelogDeal: {
    id: "h-changelog-deal",
    circle: "product",
    author: person("maya"),
    time: "3:44 PM",
    body: [text("deal 🫡")],
    conversation: "changelog",
  },
} satisfies Record<string, StoryMessage>;

export const reactionDisplays = (
  reactions: readonly StoryReaction[] = [],
  progress = 1,
): ReactionDisplay[] =>
  reactions.map(({ emoji, people }) => ({
    emoji,
    count: people.length,
    progress,
    reacted: people.includes(DEFAULT_VIEWER),
  }));

const opening = ({ message, phase }: HistoryRowOptions) =>
  messageEntry({
    message,
    display: { tag: { progress: 1, phase }, reactions: reactionDisplays(message.reactions) },
  });

const continued = (message: StoryMessage) =>
  messageEntry({
    message,
    display: { grouped: true, reactions: reactionDisplays(message.reactions) },
  });

export const HERO_HISTORY: readonly ChatEntry[] = [
  dayEntry({ id: "day-history", label: DAY_LABELS.tuesday }),
  opening({ message: HERO_HISTORY_MESSAGES.templates, phase: "decided" }),
  opening({ message: HERO_HISTORY_MESSAGES.templatesYes, phase: "decided" }),
  opening({ message: HERO_HISTORY_MESSAGES.welcomeFound, phase: "done" }),
  continued(HERO_HISTORY_MESSAGES.welcomeFixed),
  opening({ message: HERO_HISTORY_MESSAGES.pricingWording, phase: "waiting" }),
  opening({ message: HERO_HISTORY_MESSAGES.changelogIdea, phase: "agreed" }),
  opening({ message: HERO_HISTORY_MESSAGES.changelogLeo, phase: "agreed" }),
  opening({ message: HERO_HISTORY_MESSAGES.changelogSam, phase: "agreed" }),
  opening({ message: HERO_HISTORY_MESSAGES.changelogDeal, phase: "agreed" }),
];
