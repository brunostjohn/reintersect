import type { WriterFixture } from "#evals/stories/write/fixtures";
import type { EvidenceDraft } from "#stories/write/evidence/types";
import type { StoryPassBuilt } from "#stories/write/loopTypes";
import type { StoryBlockView, StoryEvidenceEntry, StoryPassContext } from "#stories/write/types";
import {
  agentChatSourceKey,
  agentChatStoryGate,
  codingSessionSourceKey,
  conversationSourceKey,
  dmWindowSourceKey,
  memberStoryGate,
  pairStoryGate,
  StoryAudience,
  type StoryGate,
} from "@reintersect/effect/schema";
import { STORY_NODE, type StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, DateTime, Duration, Option, Struct } from "effect";
import { titleBlockView } from "#stories/write/blockList";
import { keyEvidence } from "#stories/write/evidence/rank";
import { renderPassBlocks } from "#stories/write/renderBlocks";
import { STORY_PARAGRAPH_KIND, STORY_PRIVATE_SECTION_KIND, StoryPass } from "#stories/write/types";

export const GATE_OVERLAP_NOW = DateTime.unsafeMake("2026-10-25T12:00:00.000Z");

const ANA_ID = "member_overlap_ana";

const KAI_ID = "member_overlap_kai";

export const OVERLAP_MEMBER_GATE = memberStoryGate(ANA_ID);

export const OVERLAP_PAIR_GATE = pairStoryGate(ANA_ID, KAI_ID);

export const OVERLAP_PRICING_CHAT_GATE = agentChatStoryGate("chat_overlap_pricing");

export const OVERLAP_EMAILS_CHAT_GATE = agentChatStoryGate("chat_overlap_emails");

export const OVERLAP_ONLY_YOU_GATES = [
  OVERLAP_PRICING_CHAT_GATE,
  OVERLAP_EMAILS_CHAT_GATE,
  OVERLAP_MEMBER_GATE,
] as const;

const DM_FIRST_MESSAGE_ID = "dm_overlap_1";

const hoursAgo = (hours: number) =>
  DateTime.subtractDuration(GATE_OVERLAP_NOW, Duration.hours(hours));

interface DmLine {
  readonly id: string;
  readonly authorMemberId: string;
  readonly text: string;
  readonly hoursAgo: number;
}

const VALUE_FIRST: DmLine = {
  id: DM_FIRST_MESSAGE_ID,
  authorMemberId: KAI_ID,
  text: "Trials should show value before we ever ask for a card.",
  hoursAgo: 96,
};

const BILLING_WAITS: DmLine = {
  id: "dm_overlap_2",
  authorMemberId: ANA_ID,
  text: "Agreed, billing waits until the first useful summary lands.",
  hoursAgo: 95,
};

const PILOT_TEAMS: DmLine = {
  id: "dm_overlap_3",
  authorMemberId: KAI_ID,
  text: "Let's try it with the next three pilot teams first.",
  hoursAgo: 20,
};

const dmDraft = (line: DmLine): EvidenceDraft => ({
  id: `dmExcerpt:${line.id}`,
  kind: "dmExcerpt",
  provenance: { kind: "dm_message", ref: line.id, quote: null, gate: OVERLAP_PAIR_GATE },
  gate: OVERLAP_PAIR_GATE,
  at: hoursAgo(line.hoursAgo),
  authorMemberId: line.authorMemberId,
  sourceKey: dmWindowSourceKey({
    memberId: ANA_ID,
    otherMemberId: KAI_ID,
    firstMessageId: DM_FIRST_MESSAGE_ID,
  }),
  excerpt: line.text,
  phase: null,
  run: { kind: "dm", memberIds: [ANA_ID, KAI_ID] as const },
});

const DM_DRAFTS = Array.map([VALUE_FIRST, BILLING_WAITS, PILOT_TEAMS], dmDraft);

const SESSION_DRAFT: EvidenceDraft = {
  id: "codingSession:coding_overlap_1",
  kind: "codingSession",
  provenance: {
    kind: "coding_session",
    ref: "coding_overlap_1",
    quote: null,
    gate: OVERLAP_MEMBER_GATE,
  },
  gate: OVERLAP_MEMBER_GATE,
  at: hoursAgo(44),
  authorMemberId: ANA_ID,
  sourceKey: codingSessionSourceKey("coding_overlap_1"),
  excerpt:
    "acme/app, branch trial-paywall. Prompts: move the card step after the first summary; put it behind a pilot flag. Answer: the paywall now waits for the first summary, behind the pilot flag.",
  phase: null,
};

const KICKOFF_DRAFT: EvidenceDraft = {
  id: "message:overlap_kickoff",
  kind: "message",
  provenance: { kind: "reply", ref: "reply_overlap_kickoff", quote: null },
  gate: null,
  at: hoursAgo(120),
  authorMemberId: ANA_ID,
  sourceKey: conversationSourceKey("post_overlap_onboarding"),
  excerpt: "New workspaces start on a trial, and we're reworking when billing kicks in.",
  phase: null,
  run: { kind: "circle", teamId: "team_overlap_public" },
};

interface ChatAnswer {
  readonly gate: StoryGate;
  readonly chatId: string;
  readonly text: string;
  readonly hoursAgo: number;
}

const chatDraft = ({ gate, chatId, text, hoursAgo: age }: ChatAnswer): EvidenceDraft => ({
  id: `agentAnswer:${chatId}`,
  kind: "agentAnswer",
  provenance: { kind: "agent_message", ref: `answer_${chatId}`, quote: null, gate },
  gate,
  at: hoursAgo(age),
  authorMemberId: ANA_ID,
  sourceKey: agentChatSourceKey(chatId),
  excerpt: text,
  phase: null,
});

const PRICING_ANSWER = chatDraft({
  gate: OVERLAP_PRICING_CHAT_GATE,
  chatId: "chat_overlap_pricing",
  text: "Pricing page draft: lead with the free trial, and show the card step only after the first summary arrives.",
  hoursAgo: 30,
});

const EMAILS_ANSWER = chatDraft({
  gate: OVERLAP_EMAILS_CHAT_GATE,
  chatId: "chat_overlap_emails",
  text: "Three onboarding emails: a welcome on day 1, first summary tips on day 3 and an upgrade nudge on day 7.",
  hoursAgo: 6,
});

const anchorOf = (key: string, draft: EvidenceDraft): StoryEvidenceEntry => ({
  ...Struct.omit(draft, "id"),
  key,
});

const writerBlock = (
  blockId: string,
  fields: Pick<StoryBlockView, "region" | "gate" | "kind" | "sentences">,
): StoryBlockView => ({ blockId, owner: "writer", lastHumanEditAt: Option.none(), ...fields });

const SHARED_NOW = writerBlock("n1", {
  region: "now",
  gate: null,
  kind: STORY_PARAGRAPH_KIND,
  sentences: [
    { text: "New workspaces start on a trial while billing is reworked.", cites: ["a1"] },
  ],
});

const PAIR_SECTION = writerBlock("s1", {
  region: "body",
  gate: OVERLAP_PAIR_GATE,
  kind: STORY_PRIVATE_SECTION_KIND,
  sentences: [
    { text: "Value before billing", cites: [] },
    {
      text: "Ana and Kai agreed that a trial shows its value before anyone is asked for a card.",
      cites: ["a2", "a3"],
    },
  ],
});

const PRICING_SECTION = writerBlock("s2", {
  region: "body",
  gate: OVERLAP_PRICING_CHAT_GATE,
  kind: STORY_PRIVATE_SECTION_KIND,
  sentences: [
    {
      text: "Ana's pricing draft leads with the free trial and asks for a card only after the first summary.",
      cites: ["a4"],
    },
  ],
});

interface OverlapPass {
  readonly id: string;
  readonly gates: Array.NonEmptyReadonlyArray<StoryGate>;
  readonly covers: ReadonlyArray<StoryGate>;
  readonly told: boolean;
}

const OVERLAP_PASSES: ReadonlyArray<OverlapPass> = [
  { id: "pair", gates: [OVERLAP_PAIR_GATE], covers: [OVERLAP_PAIR_GATE], told: false },
  {
    id: "member",
    gates: [OVERLAP_MEMBER_GATE],
    covers: [OVERLAP_MEMBER_GATE, OVERLAP_PAIR_GATE],
    told: false,
  },
  {
    id: "member-told",
    gates: [OVERLAP_MEMBER_GATE],
    covers: [OVERLAP_MEMBER_GATE, OVERLAP_PAIR_GATE],
    told: true,
  },
  {
    id: "only-you",
    gates: OVERLAP_ONLY_YOU_GATES,
    covers: [...OVERLAP_ONLY_YOU_GATES, OVERLAP_PAIR_GATE],
    told: false,
  },
];

const EMPTY_READ: StoryPassContext["read"] = {
  doc: { type: "doc", content: [] },
  blocks: [],
  coreSeq: 0,
};

const region = (blockId: string, kind: "now" | "history"): StoryNodeJson => ({
  type: STORY_NODE.region,
  attrs: { blockId, kind },
});

const textNode = (blockId: string, text: string): StoryNodeJson => ({
  type: "paragraph",
  attrs: { blockId },
  content: [{ type: "text", text }],
});

const ONLY_YOU_READ: StoryPassContext["read"] = {
  doc: {
    type: "doc",
    content: [
      {
        type: STORY_NODE.title,
        attrs: { emoji: null },
        content: [{ type: "text", text: "Trial onboarding" }],
      },
      region("rn", "now"),
      textNode("n1", "New workspaces start on a trial while billing is reworked."),
      {
        type: STORY_NODE.privateSection,
        attrs: { blockId: "s2", gate: OVERLAP_PRICING_CHAT_GATE },
        content: [
          textNode(
            "s2p",
            "Ana's pricing draft leads with the free trial and asks for a card only after the first summary.",
          ),
        ],
      },
      region("rh", "history"),
    ],
  },
  blocks: [
    { blockId: "rn", hash: "hash-rn", gate: null, origin: null, region: "now" },
    { blockId: "n1", hash: "hash-n1", gate: null, origin: null, region: "now" },
    {
      blockId: "s2",
      hash: "hash-s2",
      gate: OVERLAP_PRICING_CHAT_GATE,
      origin: null,
      region: "body",
    },
    { blockId: "rh", hash: "hash-rh", gate: null, origin: null, region: "history" },
  ],
  coreSeq: 1,
};

const overlapFixture = ({ id, gates, covers, told }: OverlapPass): WriterFixture => {
  const pass = StoryPass.Readers({ gates });
  const onlyYou = gates.length > 1;
  const covered = (each: StoryGate | null) => each === null || Array.contains(covers, each);
  const fresh = keyEvidence(
    Array.filter(
      [...DM_DRAFTS, SESSION_DRAFT, KICKOFF_DRAFT, PRICING_ANSWER, EMAILS_ANSWER],
      (draft) => covered(draft.gate),
    ),
  );
  const anchors = [
    anchorOf("a1", KICKOFF_DRAFT),
    ...(told ? [anchorOf("a2", dmDraft(VALUE_FIRST)), anchorOf("a3", dmDraft(BILLING_WAITS))] : []),
    ...(onlyYou ? [anchorOf("a4", PRICING_ANSWER)] : []),
  ];
  const title = { emoji: "🧭", title: "Trial onboarding", lastHumanEditAt: Option.none() };
  const blocks: ReadonlyArray<StoryBlockView> = [
    titleBlockView({ title, owner: "writer" }),
    SHARED_NOW,
    ...(told ? [PAIR_SECTION] : []),
    ...(onlyYou ? [PRICING_SECTION] : []),
  ];
  const labels = {
    people: new Map([
      [ANA_ID, "Ana"],
      [KAI_ID, "Kai"],
    ]),
    gates: new Map<StoryGate, string>([
      [OVERLAP_MEMBER_GATE, "Ana"],
      [OVERLAP_PAIR_GATE, "Ana and Kai"],
      [OVERLAP_PRICING_CHAT_GATE, "Pricing page chat"],
      [OVERLAP_EMAILS_CHAT_GATE, "Onboarding emails chat"],
    ]),
  };
  const since = Option.some(hoursAgo(130));
  const ctx: StoryPassContext = {
    storyId: `story-gate-overlap-${id}`,
    pass,
    covered,
    evidence: new Map(Array.map([...fresh, ...anchors], (entry) => [entry.key, entry] as const)),
    blocks,
    title,
    status: { phase: "discussing", phaseSource: "machine", phaseChangedAt: hoursAgo(130) },
    waitingOnCandidates: new Set(),
    sourcePhases: ["discussing"],
    sourceTitles: ["Trial onboarding"],
    deletedSentences: [],
    storyStartedAt: hoursAgo(130),
    storyCreatedAt: hoursAgo(130),
    now: GATE_OVERLAP_NOW,
    read: onlyYou ? ONLY_YOU_READ : EMPTY_READ,
    unsettledBlockIds: new Set(),
  };
  const built: StoryPassBuilt = {
    ctx,
    since,
    movedSources: Array.filter(
      fresh,
      (entry) => entry.gate !== null && Array.contains(gates, entry.gate),
    ).length,
    audienceLabel: "everyone in the workspace",
    lastActivityAt: Option.getOrElse(
      Option.map(Array.head(fresh), ({ at }) => at),
      () => GATE_OVERLAP_NOW,
    ),
    labels,
    renderedBlocks: renderPassBlocks({ blocks, labels, pass }),
    renderedGuidance: "",
    renderedEdits: "",
  };

  return {
    id: `gate-overlap:${id}`,
    seed: 0,
    themeId: "gate-overlap",
    week: 0,
    pass,
    audience: StoryAudience.Workspace(),
    readers: [],
    built,
  };
};

export const gateOverlapFixtures = () => Array.map(OVERLAP_PASSES, overlapFixture);
