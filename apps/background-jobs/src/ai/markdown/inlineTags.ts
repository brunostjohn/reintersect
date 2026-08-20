import type { AgentMdxTagMeta } from "./types";

export interface MentionAttrs {
  type: "circle" | "person" | "conversation";
  id?: string;
  slug?: string;
}

export const MENTION_META = {
  name: "Mention",
  placement: "inline",
  selfClosing: true,
  description:
    "References a circle, person, or conversation as a live chip the reader can hover and click.",
  example: 'Ask in <Mention type="circle" id="01JCIRCLE" /> before shipping.',
  whenToUse:
    "Whenever you name a circle, person, or conversation you have an id for — a chip beats a bare name. Never invent an id; an unknown id renders as an unavailable chip. Do not add a label attribute — the chip resolves the current name itself.",
  propDescriptions: {
    type: 'One of "circle", "person", or "conversation".',
    id: "The item's id. Prefer it always: circle ids are listed in your context and returned by GetCircles; conversation ids come from GetConversations and GetConversationContents.",
    slug: 'Circle slug, accepted for circles only when you have no id: <Mention type="circle" slug="design" />.',
  },
} as const satisfies AgentMdxTagMeta<MentionAttrs>;

export interface BadgeAttrs {
  label: string;
  variant?: "secondary" | "default" | "outline" | "destructive";
}

export const BADGE_META = {
  name: "Badge",
  placement: "inline",
  selfClosing: true,
  description: "A small status pill for short labels like states, categories, or counts.",
  example: 'Deploys are <Badge label="paused" variant="destructive" /> until the incident closes.',
  whenToUse:
    "For one-or-two-word statuses and labels inline with the sentence. Not a substitute for emphasis — use **bold** for that — and never for whole sentences.",
  propDescriptions: {
    label: "The short text inside the pill.",
    variant: 'Visual tone: "secondary" (default), "default" (brand), "outline", or "destructive".',
  },
} as const satisfies AgentMdxTagMeta<BadgeAttrs>;

export interface KbdAttrs {
  keys: string;
}

export const KBD_META = {
  name: "Kbd",
  placement: "inline",
  selfClosing: true,
  description: "A keyboard shortcut chip with platform-aware modifier glyphs.",
  example: 'Press <Kbd keys="mod+K" /> to open the command menu.',
  whenToUse:
    'Whenever you tell the reader to press keys. Write "mod" for the platform command or control key so both platforms read correctly.',
  propDescriptions: {
    keys: 'The shortcut with keys joined by +, like "mod+K", "shift+enter", or "ctrl+alt+P".',
  },
} as const satisfies AgentMdxTagMeta<KbdAttrs>;
