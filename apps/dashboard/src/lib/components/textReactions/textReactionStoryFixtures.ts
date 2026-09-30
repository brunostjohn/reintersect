import type { JSONContent } from "@tiptap/core";
import type { TeamReactionRow, TextReactionTarget } from "./types.ts";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import {
  createTextAnchor,
  projectAnchorText,
  type TextAnchor,
} from "@reintersect/tiptap/isomorphic";

export const STORY_VIEWER = {
  memberId: "member-sam",
  orgId: "organization-story",
  userId: "user-sam",
};

export const STORY_TARGET: TextReactionTarget = {
  kind: "post",
  id: "post-story",
  postId: "post-story",
  teamId: "circle-story",
  rootReplyId: null,
};

export const STORY_DOCUMENT: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "We agreed to ship the new onboarding checklist on Friday, with the empty states polished first.",
        },
      ],
    },
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "Pricing stays as it is until the trial numbers come back from the first cohort.",
        },
      ],
    },
  ],
};

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

export const DENSE_DOCUMENT: JSONContent = {
  type: "doc",
  content: [
    paragraph(
      "Before we lock the release window the rollout order needs one more pass: the checkout retry logic ships first, then the invoice exports, then the dashboard filters, and only after those three are stable do we turn on the new notification digest for every workspace.",
    ),
    paragraph(
      "Support has asked twice for a plain summary of what changes for customers on trial, so the changelog entry should lead with the trial limits, then the export formats, then the keyboard shortcuts, and it should avoid the internal names we use for the pipeline stages.",
    ),
    paragraph(
      "If the migration finishes before Thursday we can still hit the Friday window; if it slips, the fallback is to ship the filters alone and hold the digest until the following week, which nobody loves but keeps the on-call load predictable over the weekend.",
    ),
    paragraph(
      "Please react to the parts you disagree with rather than replying inline, so we can see at a glance which steps are contested and which ones everyone is fine with.",
    ),
  ],
};

const STORY_TEXT = projectAnchorText(STORY_DOCUMENT);
const DENSE_TEXT = projectAnchorText(DENSE_DOCUMENT);

const anchorIn = (text: string, exact: string) => {
  const start = text.indexOf(exact);

  return createTextAnchor({ text, start, end: start + exact.length });
};

const anchorFor = (exact: string) => anchorIn(STORY_TEXT, exact);
const denseAnchor = (exact: string) => anchorIn(DENSE_TEXT, exact);

export const SHIP_ANCHOR = anchorFor("ship the new onboarding checklist on Friday");
export const PRICING_ANCHOR = anchorFor("Pricing stays as it is");
export const EMPTY_STATES_ANCHOR = anchorFor("empty states polished first");
export const ORPHANED_ANCHOR: TextAnchor = {
  exact: "launch the referral programme",
  prefix: "We agreed to ",
  suffix: " next week",
  start: 13,
};

const PEOPLE = [
  { key: "sam", firstName: "Sam", lastName: "Rivera" },
  { key: "alex", firstName: "Alex", lastName: "Morgan" },
  { key: "priya", firstName: "Priya", lastName: "Shah" },
  { key: "mateo", firstName: "Mateo", lastName: "Lopez" },
  { key: "june", firstName: "June", lastName: "Park" },
  { key: "noah", firstName: "Noah", lastName: "Williams" },
] as const;

type StoryPerson = (typeof PEOPLE)[number]["key"];

interface StoryReactionOptions {
  id: string;
  person: StoryPerson;
  emoji: string;
  anchor?: TextAnchor | null;
}

export const storyReaction = ({
  id,
  person,
  emoji,
  anchor = null,
}: StoryReactionOptions): TeamReactionRow => {
  const profile = PEOPLE.find(({ key }) => key === person) ?? PEOPLE[0];

  return {
    id,
    emoji,
    anchor,
    createdByTeamMember: {
      member: {
        id: `member-${profile.key}`,
        user: {
          id: `user-${profile.key}`,
          name: `${profile.firstName} ${profile.lastName}`,
          firstName: profile.firstName,
          lastName: profile.lastName,
          image: null,
        },
      },
    },
  };
};

type StoryAgentReactionOptions = Omit<StoryReactionOptions, "person">;

export const storyAgentReaction = ({
  id,
  emoji,
  anchor = null,
}: StoryAgentReactionOptions): TeamReactionRow => ({
  id,
  emoji,
  anchor,
  actorId: CIRCLE_AGENT_ACTOR_ID,
});

export const POPULATED_REACTIONS: readonly TeamReactionRow[] = [
  storyReaction({ id: "r1", person: "alex", emoji: "🚀", anchor: SHIP_ANCHOR }),
  storyReaction({ id: "r2", person: "priya", emoji: "🚀", anchor: SHIP_ANCHOR }),
  storyReaction({ id: "r3", person: "mateo", emoji: "🚀", anchor: SHIP_ANCHOR }),
  storyReaction({ id: "r4", person: "june", emoji: "🚀", anchor: SHIP_ANCHOR }),
  storyReaction({ id: "r5", person: "sam", emoji: "👀", anchor: SHIP_ANCHOR }),
  storyReaction({ id: "r6", person: "noah", emoji: "👀", anchor: SHIP_ANCHOR }),
  storyReaction({ id: "r7", person: "priya", emoji: "🤔", anchor: PRICING_ANCHOR }),
  storyReaction({ id: "r8", person: "alex", emoji: "👍" }),
  storyReaction({ id: "r10", person: "sam", emoji: "💯", anchor: EMPTY_STATES_ANCHOR }),
  storyReaction({ id: "r11", person: "june", emoji: "💯", anchor: EMPTY_STATES_ANCHOR }),
  storyReaction({ id: "r12", person: "noah", emoji: "🎉", anchor: EMPTY_STATES_ANCHOR }),
  storyReaction({ id: "r13", person: "mateo", emoji: "❤️", anchor: EMPTY_STATES_ANCHOR }),
  storyReaction({ id: "r14", person: "alex", emoji: "👏", anchor: EMPTY_STATES_ANCHOR }),
];

export const REINTERSECT_REACTIONS: readonly TeamReactionRow[] = [
  storyAgentReaction({ id: "agent-1", emoji: "👀", anchor: SHIP_ANCHOR }),
  storyReaction({ id: "agent-r1", person: "alex", emoji: "👀", anchor: SHIP_ANCHOR }),
  storyAgentReaction({ id: "agent-2", emoji: "🚀", anchor: SHIP_ANCHOR }),
];

export const WHOLE_REACTIONS: readonly TeamReactionRow[] = [
  storyReaction({ id: "r1", person: "alex", emoji: "👍" }),
  storyReaction({ id: "r2", person: "priya", emoji: "🎉" }),
];

export const ORPHANED_REACTIONS: readonly TeamReactionRow[] = [
  ...POPULATED_REACTIONS,
  storyReaction({ id: "r9", person: "mateo", emoji: "🔥", anchor: ORPHANED_ANCHOR }),
];

const DENSE_GROUPS: ReadonlyArray<{ exact: string; emojis: readonly string[] }> = [
  { exact: "checkout retry logic ships first", emojis: ["🚀", "🚀", "👀"] },
  { exact: "invoice exports", emojis: ["🤔"] },
  { exact: "dashboard filters", emojis: ["👍", "👍"] },
  { exact: "notification digest for every workspace", emojis: ["💯", "🎉", "❤️", "👏"] },
  { exact: "plain summary of what changes for customers on trial", emojis: ["👀", "👀", "🤔"] },
  { exact: "keyboard shortcuts", emojis: ["🎉"] },
  { exact: "internal names we use for the pipeline stages", emojis: ["💯", "💯"] },
  { exact: "before Thursday", emojis: ["🤔", "👀"] },
  { exact: "ship the filters alone and hold the digest until the following week", emojis: ["👍"] },
  { exact: "on-call load predictable over the weekend", emojis: ["❤️", "👏", "🚀"] },
  { exact: "react to the parts you disagree with", emojis: ["👀"] },
  { exact: "everyone is fine with", emojis: ["🎉", "🎉", "💯", "👍", "❤️"] },
];

const DENSE_PEOPLE = ["alex", "priya", "mateo", "june", "noah", "sam"] as const;

export const DENSE_REACTIONS: readonly TeamReactionRow[] = DENSE_GROUPS.flatMap(
  ({ exact, emojis }, groupIndex) =>
    emojis.map((emoji, index) =>
      storyReaction({
        id: `dense-${groupIndex}-${index}`,
        person: DENSE_PEOPLE[(groupIndex + index) % DENSE_PEOPLE.length],
        emoji,
        anchor: denseAnchor(exact),
      }),
    ),
);

export const SHIP_REACTIONS: readonly TeamReactionRow[] = [
  storyReaction({ id: "ship-1", person: "alex", emoji: "🚀", anchor: SHIP_ANCHOR }),
  storyReaction({ id: "ship-2", person: "priya", emoji: "🚀", anchor: SHIP_ANCHOR }),
  storyReaction({ id: "ship-3", person: "mateo", emoji: "👀", anchor: SHIP_ANCHOR }),
];
