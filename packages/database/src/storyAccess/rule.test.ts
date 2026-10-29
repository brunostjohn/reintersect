import type { StoryAudienceRow, StoryReaderFacts } from "./types.ts";
import { HashSet } from "effect";
import { describe, expect, it } from "vitest";
import { STORY_PARITY_CASES } from "#storyAccess/parity/cases";
import { STORY_PARITY_FACTS } from "#storyAccess/parity/readers";
import { readerPassesStoryGate, storyAudienceAllows, storyComposeAllows } from "./rule.ts";
import { StoryReaderGate } from "./types.ts";

const BRUNO = "bruno";
const FABIA = "fabia";
const AUSTIN = "austin";
const ORG = "org";

const brunoFacts = (overrides: Partial<StoryReaderFacts> = {}): StoryReaderFacts => ({
  memberId: BRUNO,
  organizationId: ORG,
  active: true,
  readableTeamIds: HashSet.make("allHands"),
  readableAgentChatIds: HashSet.make("brunoChat"),
  ...overrides,
});

const story = (overrides: Partial<StoryAudienceRow> = {}): StoryAudienceRow => ({
  id: "story",
  organizationId: ORG,
  audienceKind: "workspace",
  audienceTeamId: null,
  audiencePairAId: null,
  audiencePairBId: null,
  audienceAgentConversationId: null,
  audienceMemberId: null,
  ...overrides,
});

describe("readerPassesStoryGate", () => {
  it("passes a circle the reader can read and fails a private circle they aren't in", () => {
    expect(
      readerPassesStoryGate(StoryReaderGate.Circle({ teamId: "allHands" }), brunoFacts()),
    ).toBe(true);
    expect(
      readerPassesStoryGate(StoryReaderGate.Circle({ teamId: "fabiaOnly" }), brunoFacts()),
    ).toBe(false);
  });

  it("passes a pair only for its two members", () => {
    const pair = StoryReaderGate.Pair({ memberAId: AUSTIN, memberBId: BRUNO });

    expect(readerPassesStoryGate(pair, brunoFacts())).toBe(true);
    expect(readerPassesStoryGate(pair, brunoFacts({ memberId: AUSTIN }))).toBe(true);
    expect(readerPassesStoryGate(pair, brunoFacts({ memberId: FABIA }))).toBe(false);
  });

  it("passes an agent chat the reader can read and nothing else", () => {
    const readable = StoryReaderGate.AgentChat({ agentConversationId: "brunoChat" });
    const unreadable = StoryReaderGate.AgentChat({ agentConversationId: "fabiaChat" });

    expect(readerPassesStoryGate(readable, brunoFacts())).toBe(true);
    expect(readerPassesStoryGate(unreadable, brunoFacts())).toBe(false);
  });

  it("passes a member gate only for that member", () => {
    expect(readerPassesStoryGate(StoryReaderGate.Member({ memberId: BRUNO }), brunoFacts())).toBe(
      true,
    );
    expect(readerPassesStoryGate(StoryReaderGate.Member({ memberId: FABIA }), brunoFacts())).toBe(
      false,
    );
  });

  it("fails every gate for a deactivated member, even ones naming them", () => {
    const deactivated = brunoFacts({ active: false });

    expect(readerPassesStoryGate(StoryReaderGate.Circle({ teamId: "allHands" }), deactivated)).toBe(
      false,
    );
    expect(
      readerPassesStoryGate(
        StoryReaderGate.Pair({ memberAId: AUSTIN, memberBId: BRUNO }),
        deactivated,
      ),
    ).toBe(false);
    expect(
      readerPassesStoryGate(
        StoryReaderGate.AgentChat({ agentConversationId: "brunoChat" }),
        deactivated,
      ),
    ).toBe(false);
    expect(readerPassesStoryGate(StoryReaderGate.Member({ memberId: BRUNO }), deactivated)).toBe(
      false,
    );
  });
});

describe("storyAudienceAllows", () => {
  it("lets every active member of the workspace open a workspace story", () => {
    expect(storyAudienceAllows(story(), brunoFacts())).toBe(true);
    expect(storyAudienceAllows(story(), brunoFacts({ memberId: FABIA }))).toBe(true);
  });

  it("refuses deactivated members and members of another workspace", () => {
    expect(storyAudienceAllows(story(), brunoFacts({ active: false }))).toBe(false);
    expect(storyAudienceAllows(story(), brunoFacts({ organizationId: "elsewhere" }))).toBe(false);
  });

  it("opens a circle story only for readers of that circle", () => {
    expect(
      storyAudienceAllows(
        story({ audienceKind: "circle", audienceTeamId: "allHands" }),
        brunoFacts(),
      ),
    ).toBe(true);
    expect(
      storyAudienceAllows(
        story({ audienceKind: "circle", audienceTeamId: "fabiaOnly" }),
        brunoFacts(),
      ),
    ).toBe(false);
  });

  it("opens a pair story only for its two members", () => {
    const pairStory = story({
      audienceKind: "pair",
      audiencePairAId: AUSTIN,
      audiencePairBId: BRUNO,
    });

    expect(storyAudienceAllows(pairStory, brunoFacts())).toBe(true);
    expect(storyAudienceAllows(pairStory, brunoFacts({ memberId: FABIA }))).toBe(false);
  });

  it("opens an agent chat story only for readers of that chat", () => {
    expect(
      storyAudienceAllows(
        story({ audienceKind: "agentChat", audienceAgentConversationId: "brunoChat" }),
        brunoFacts(),
      ),
    ).toBe(true);
    expect(
      storyAudienceAllows(
        story({ audienceKind: "agentChat", audienceAgentConversationId: "fabiaChat" }),
        brunoFacts(),
      ),
    ).toBe(false);
  });

  it("opens a member story only for that member, and never once they're deactivated", () => {
    const own = story({ audienceKind: "member", audienceMemberId: BRUNO });

    expect(storyAudienceAllows(own, brunoFacts())).toBe(true);
    expect(storyAudienceAllows(own, brunoFacts({ memberId: FABIA }))).toBe(false);
    expect(storyAudienceAllows(own, brunoFacts({ active: false }))).toBe(false);
  });

  it("refuses a gated audience whose container id is missing", () => {
    expect(storyAudienceAllows(story({ audienceKind: "circle" }), brunoFacts())).toBe(false);
    expect(
      storyAudienceAllows(story({ audienceKind: "pair", audiencePairAId: BRUNO }), brunoFacts()),
    ).toBe(false);
    expect(storyAudienceAllows(story({ audienceKind: "agentChat" }), brunoFacts())).toBe(false);
    expect(storyAudienceAllows(story({ audienceKind: "member" }), brunoFacts())).toBe(false);
  });
});

describe("storyComposeAllows", () => {
  it("opens a composing story only for the member who asked for it", () => {
    const composing = { composeState: "finding" as const, composeRequestedByMemberId: BRUNO };

    expect(storyComposeAllows(composing, BRUNO)).toBe(true);
    expect(storyComposeAllows(composing, FABIA)).toBe(false);
    expect(storyComposeAllows({ ...composing, composeState: "failed" }, FABIA)).toBe(false);
  });

  it("opens a written story for everyone", () => {
    expect(
      storyComposeAllows({ composeState: null, composeRequestedByMemberId: null }, FABIA),
    ).toBe(true);
  });
});

describe("story audience parity", () => {
  it.each(STORY_PARITY_CASES)("$name", ({ story: parity, reader, expected }) => {
    expect(storyAudienceAllows(parity.row, STORY_PARITY_FACTS[reader])).toBe(expected.rule);
  });
});
