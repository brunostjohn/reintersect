import type { StoredStoryPayload } from "@reintersect/background-jobs";
import type { PublicChatTurn } from "@reintersect/effect/types";
import { describe, expect, it } from "@effect/vitest";
import { connectViewReferenceKey, parseExternalReferenceUrl } from "@reintersect/effect/schema";
import { Array, DateTime, HashMap, HashSet, Option } from "effect";
import { cleanNode } from "#publicLinks/snapshot/storyClean";
import { EMPTY_STORY_RESOURCES } from "#publicLinks/snapshot/storyMedia";
import { pruneStoredStory, publicStory, storyEvidenceKeys } from "./readStory";

const AT = DateTime.unsafeMake(Date.UTC(2026, 9, 20, 9));

const GONE = "decision:decision-gone";

const LIVE = "decision:decision-live";

const MASTHEAD = {
  emoji: null,
  title: "Launch",
  phase: "doing",
  whereStands: null,
  people: [],
} as const;

const chart = (blockId: string, machine: boolean, keys: ReadonlyArray<string>) => ({
  type: "storyChart",
  attrs: { blockId, chart: { kind: "bar" }, sources: [], keys, machine },
});

const prose = (id: string, machine: boolean, node: unknown) =>
  ({
    _tag: "prose",
    id,
    region: "body",
    machine,
    content: { type: "doc", content: [node] },
  }) as const;

const CHARTS: StoredStoryPayload = {
  masthead: MASTHEAD,
  blocks: [
    prose("machine-chart", true, chart("chart-machine", true, [GONE])),
    prose("person-chart", false, chart("chart-person", false, [GONE])),
    prose("live-chart", true, chart("chart-live", true, [LIVE])),
  ],
  resources: EMPTY_STORY_RESOURCES,
  mastheadCites: [],
};

const referenceAttrs = (url: string) => ({
  ...Option.getOrThrow(Option.fromNullable(parseExternalReferenceUrl(url))),
  title: null,
});

const KEPT_REFERENCE = referenceAttrs("https://linear.app/acme/issue/ENG-1/kept");

const GONE_REFERENCE = referenceAttrs("https://linear.app/acme/issue/ENG-2/gone");

const userTurn = (id: string, reference: typeof KEPT_REFERENCE): PublicChatTurn => ({
  _tag: "user",
  id,
  createdAt: AT,
  author: {
    id: "actor-ada",
    name: "Ada",
    avatarUrl: null,
    kind: "member",
    workspaceName: "Reintersect",
    peerKind: null,
  },
  content: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "externalReference", attrs: reference }] }],
  },
  fileIds: [],
});

const assistantTurn = (id: string, memberId: string): PublicChatTurn => ({
  _tag: "assistant",
  id,
  createdAt: AT,
  parts: [{ _tag: "text", markdown: `Ask <Mention type="person" id="${memberId}"> first.` }],
});

const referenceResource = (title: string) => ({
  provider: "linear",
  kind: "issue",
  title,
  url: "https://linear.app/acme",
});

const AGENT_RUN: StoredStoryPayload = {
  masthead: MASTHEAD,
  blocks: [
    {
      _tag: "agentRun",
      id: "agent",
      region: "body",
      title: "Research",
      agent: { name: "Reintersect", seed: "chat-1", harness: null },
      turns: [
        userTurn("event-kept", KEPT_REFERENCE),
        assistantTurn("answer-kept", "member-kept"),
        userTurn("event-gone", GONE_REFERENCE),
        assistantTurn("answer-gone", "member-gone"),
      ],
    },
  ],
  resources: {
    ...EMPTY_STORY_RESOURCES,
    mentions: {
      "person:member-kept": { kind: "person", name: "Kai", avatarUrl: null },
      "person:member-gone": { kind: "person", name: "Grace", avatarUrl: null },
    },
    references: {
      [connectViewReferenceKey(KEPT_REFERENCE)]: referenceResource("Kept issue"),
      [connectViewReferenceKey(GONE_REFERENCE)]: referenceResource("Gone issue"),
    },
  },
  mastheadCites: [],
};

const prunedCharts = pruneStoredStory(CHARTS, {
  liveKeys: HashSet.make(LIVE),
  activePeople: HashSet.empty(),
});

describe("pruneStoredStory charts", () => {
  it("checks every chart's frozen sources at read time", () => {
    expect(storyEvidenceKeys(CHARTS)).toStrictEqual([GONE, LIVE]);
  });

  it("drops a machine chart whose sources are gone and keeps a person's chart", () => {
    expect(Array.map(prunedCharts.blocks, ({ id }) => id)).toStrictEqual([
      "person-chart",
      "live-chart",
    ]);
  });

  it("never shows the frozen sources or who drew the chart", () => {
    expect(publicStory(prunedCharts).blocks).toMatchObject([
      { content: { content: [{ attrs: { blockId: "chart-person", sources: [] } }] } },
      { content: { content: [{ attrs: { blockId: "chart-live", sources: [] } }] } },
    ]);
    expect(JSON.stringify(publicStory(prunedCharts))).not.toContain('"keys"');
    expect(JSON.stringify(publicStory(prunedCharts))).not.toContain("decision-");
  });

  it("freezes a chart's sources as keys with who drew it", () => {
    const frozen = cleanNode(
      {
        type: "storyChart",
        attrs: {
          blockId: "chart-1",
          chart: { kind: "bar" },
          sources: [{ kind: "decision", ref: "decision-1", quote: "Ship it" }],
        },
      },
      {
        machine: false,
        deletable: false,
        origins: HashMap.make(["chart-1", { machine: true, deletable: true }]),
        facts: { quotes: HashMap.empty(), videoOwners: HashMap.empty() },
      },
    );

    expect(frozen.nodes).toMatchObject([
      { attrs: { sources: [], keys: ["decision:decision-1"], machine: true } },
    ]);
  });
});

describe("pruneStoredStory agent run leftovers", () => {
  it("drops the mentions and references of agent turns that are gone", () => {
    const pruned = pruneStoredStory(AGENT_RUN, {
      liveKeys: HashSet.make("agentMessage:event-kept", "agentMessage:answer-kept"),
      activePeople: HashSet.empty(),
    });

    expect(Object.keys(pruned.resources.mentions)).toStrictEqual(["person:member-kept"]);
    expect(Object.keys(pruned.resources.references)).toStrictEqual([
      connectViewReferenceKey(KEPT_REFERENCE),
    ]);
  });
});
