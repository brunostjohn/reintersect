import type { JSONContent } from "@tiptap/core";
import type { StoryGateLabel, StoryGatePerson } from "./types.ts";
import { STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic";

export const STORY_FIXTURE_GATES = {
  circle: "circle:team-design",
  pair: "pair:member-ada:member-grace",
  agentChat: "agentChat:chat-pricing",
  member: "member:member-ada",
} as const;

const person = (id: string, name: string): StoryGatePerson => ({ id, name, imageUrl: null });

const ADA = person("member-ada", "Ada Lovelace");
const GRACE = person("member-grace", "Grace Hopper");

const DESIGN_PEOPLE = [
  ADA,
  GRACE,
  person("member-katherine", "Katherine Johnson"),
  person("member-alan", "Alan Turing"),
  person("member-margaret", "Margaret Hamilton"),
  person("member-hedy", "Hedy Lamarr"),
  person("member-claude", "Claude Shannon"),
  person("member-barbara", "Barbara Liskov"),
];

export const STORY_FIXTURE_GATE_LABELS: Readonly<Record<string, StoryGateLabel>> = {
  [STORY_FIXTURE_GATES.circle]: {
    kind: "circle",
    label: "Design",
    people: DESIGN_PEOPLE,
    peopleCount: 14,
  },
  [STORY_FIXTURE_GATES.pair]: {
    kind: "pair",
    label: "Grace",
    people: [ADA, GRACE],
    peopleCount: 2,
  },
  [STORY_FIXTURE_GATES.agentChat]: {
    kind: "agentChat",
    label: "Pricing research",
    people: [ADA, GRACE, DESIGN_PEOPLE[2]],
    peopleCount: 3,
  },
  [STORY_FIXTURE_GATES.member]: { kind: "member", label: "Ada", people: [ADA], peopleCount: 1 },
};

const text = (value: string, gate?: string): JSONContent =>
  gate === undefined
    ? { type: "text", text: value }
    : { type: "text", text: value, marks: [{ type: STORY_GATE_MARK, attrs: { gate } }] };

const paragraph = (...content: Array<JSONContent>): JSONContent => ({
  type: "paragraph",
  content,
});

export const storyTitleNode = (title: string, emoji: string | null = "🚀"): JSONContent => ({
  type: STORY_NODE.title,
  attrs: { emoji },
  content: title === "" ? [] : [text(title)],
});

const region = (kind: "now" | "history", blockId: string): JSONContent => ({
  type: STORY_NODE.region,
  attrs: { kind, blockId },
});

export const privateSectionNode = (gate: string, blockId = "block-private"): JSONContent => ({
  type: STORY_NODE.privateSection,
  attrs: { gate, blockId },
  content: [
    paragraph(
      text("Grace moves to the payments team after launch, so Ada owns the release checklist."),
    ),
    paragraph(text("Keep this out of the all-hands until the offer letter is signed.")),
  ],
});

export const storyDocument = (...content: Array<JSONContent>): JSONContent => ({
  type: "doc",
  content,
});

export const GATED_PARAGRAPH = paragraph(
  text("We're shipping the iOS beta to the first 40 teams on Friday. "),
  text("Pricing stays at the founder rate until March,", STORY_FIXTURE_GATES.circle),
  text(" and Android follows two weeks later."),
);

const HIDDEN_BLOCK: JSONContent = {
  type: STORY_NODE.hiddenBlock,
  attrs: { id: "hiddenBlockAnchor00001" },
};

const HIDDEN_INLINE: JSONContent = {
  type: STORY_NODE.hiddenInline,
  attrs: { id: "hiddenInlineAnchor0001" },
};

export const FULL_STORY = storyDocument(
  storyTitleNode("Mobile app launch"),
  region("now", "block-now"),
  GATED_PARAGRAPH,
  privateSectionNode(STORY_FIXTURE_GATES.pair),
  paragraph(text("Push notifications stay behind a flag until the crash rate is under 0.5%.")),
  HIDDEN_BLOCK,
  paragraph(
    text("The release candidate is"),
    HIDDEN_INLINE,
    text(" on TestFlight and the store listing is in review."),
  ),
  region("history", "block-history"),
  paragraph(
    text(
      "In September the team chose React Native over a second Svelte codebase, mostly to reuse the editor.",
    ),
  ),
  paragraph(text("The first TestFlight build went out on October 3.")),
);

export const HIDDEN_ANCHORS_STORY = storyDocument(
  storyTitleNode("Hiring plan"),
  paragraph(text("Two engineers start in November.")),
  HIDDEN_BLOCK,
  paragraph(text("Design interviews wrap up next week.")),
);

export const GATE_MARK_STORY = storyDocument(storyTitleNode("Pricing"), GATED_PARAGRAPH);

export const privateSectionStory = (gate: string) =>
  storyDocument(
    storyTitleNode("Team changes", "🧭"),
    paragraph(text("The launch keeps its date.")),
    privateSectionNode(gate),
    paragraph(text("Everyone else picks up their tickets from the board.")),
  );

const liveNode = (kind: string): JSONContent => ({ type: STORY_NODE.live, attrs: { kind } });

const HEADED_SECTION: JSONContent = {
  type: STORY_NODE.privateSection,
  attrs: { gate: STORY_FIXTURE_GATES.circle, blockId: "block-headed-private" },
  content: [
    { type: "heading", attrs: { level: 2 }, content: [text("Memory and inference")] },
    paragraph(
      text("Ada said maintenance merges duplicate facts and drops the ones that went stale."),
    ),
  ],
};

export const EDITOR_STORY = storyDocument(
  storyTitleNode("Mobile app launch"),
  GATED_PARAGRAPH,
  HEADED_SECTION,
  region("now", "block-now"),
  paragraph(text("The release candidate is on TestFlight and the store listing is in review.")),
  liveNode("conversations"),
  liveNode("decisions"),
  region("history", "block-history"),
  paragraph(text("The first TestFlight build went out on October 3.")),
);

export const EMPTY_EDITOR_STORY = storyDocument(
  storyTitleNode("", "🌱"),
  region("now", "block-now"),
  liveNode("conversations"),
  liveNode("decisions"),
  region("history", "block-history"),
);

export const UNSET_EMOJI_STORY = storyDocument(
  storyTitleNode("Hiring plan", null),
  paragraph(text("Two engineers start in November.")),
);

export const BOTTOM_TEXT_STORY = storyDocument(
  storyTitleNode("Pricing"),
  paragraph(text("The founder rate holds until March.")),
  paragraph(text("Annual plans get two months free.")),
  liveNode("conversations"),
  region("history", "block-history"),
  paragraph(text("We moved to per-seat pricing in August.")),
);
