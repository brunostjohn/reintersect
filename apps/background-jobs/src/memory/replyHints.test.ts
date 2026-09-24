import type { RetrievedMemory } from "@reintersect/agent-memory";
import type { ReplyHintDecision } from "#memory/replyHints";
import { describe, expect, it } from "@effect/vitest";
import { appUrl } from "@reintersect/effect/utils";
import { HashMap } from "effect";
import { groundedReplyMemories, replyHintCitations } from "#memory/replyHints";

const RECORDED_ON = Date.UTC(2026, 8, 1);

const ORGANIZATION_ID = "organization-1";

const memory = (id: string, overrides: Partial<RetrievedMemory> = {}): RetrievedMemory => ({
  id,
  text: "All Hands runs a launch retrospective after every release.",
  kind: "knowledge",
  salience: "useful",
  entities: [],
  scope: { kind: "circle", organizationId: ORGANIZATION_ID, teamId: "team-1" },
  aboutMemberId: null,
  createdAt: new Date(RECORDED_ON),
  validUntil: null,
  dueAt: null,
  tag: null,
  score: 0.5,
  hop: 0,
  sources: [],
  ...overrides,
});

const DECISION: ReplyHintDecision = {
  decisionId: "decision-1",
  postId: "post-1",
  teamSlug: "all-hands",
  title: "Digest windows are four hours",
};

describe("replyHintCitations", () => {
  it("cites a memory with its newest linked source", () => {
    const citations = replyHintCitations({
      decisions: HashMap.empty<string, ReplyHintDecision>(),
      keys: ["m:mem_1"],
      memories: [
        memory("mem_1", {
          sources: [
            { kind: "connector", permalink: null, label: "Linear issue ABC-123" },
            {
              kind: "post",
              permalink: `${appUrl}/circles/all-hands/conversation/post-9`,
              label: "Retro",
            },
          ],
        }),
      ],
    });

    expect(citations).toEqual([
      {
        kind: "memory",
        memoryId: "mem_1",
        memoryKind: "knowledge",
        text: "All Hands runs a launch retrospective after every release.",
        recordedOn: RECORDED_ON,
        sourceLabel: "Retro",
        permalink: `${appUrl}/circles/all-hands/conversation/post-9`,
      },
    ]);
  });

  it("cites a memory a decision was mirrored from as that decision", () => {
    const citations = replyHintCitations({
      decisions: HashMap.make(["mem_1", DECISION] as const),
      keys: ["m:mem_1"],
      memories: [memory("mem_1")],
    });

    expect(citations).toEqual([
      {
        kind: "decision",
        decisionId: "decision-1",
        postId: "post-1",
        teamSlug: "all-hands",
        title: "Digest windows are four hours",
        permalink: `${appUrl}/circles/all-hands/conversation/post-1`,
      },
    ]);
  });

  it("keeps the cited order and drops a key nothing was retrieved for", () => {
    const citations = replyHintCitations({
      decisions: HashMap.empty<string, ReplyHintDecision>(),
      keys: ["c:post_1", "m:mem_2", "m:mem_1"],
      memories: [memory("mem_1"), memory("mem_2")],
    });

    expect(citations.map((citation) => citation.kind === "memory" && citation.memoryId)).toEqual([
      "mem_2",
      "mem_1",
    ]);
  });
});

describe("groundedReplyMemories", () => {
  it("keeps a memory whose words answer the ask, plural or not", () => {
    const kept = memory("mem_1", {
      text: "The All Hands circle digests new conversations on four hour windows.",
    });

    expect(
      groundedReplyMemories({
        memories: [kept],
        question: "How long is the digest window?",
      }),
    ).toEqual([kept]);
  });

  it("drops a memory that only shares the people the reply names", () => {
    const kept = memory("mem_1", { text: "Fabia Becaus owns billing after the migration." });
    const dropped = memory("mem_2", { text: "Austin Powers joined the launch circle." });

    expect(
      groundedReplyMemories({
        memories: [kept, dropped],
        question: "@Austin Powers who owns billing after the migration",
      }),
    ).toEqual([kept]);
  });

  it("keeps nothing for a reply that is only mention chips", () => {
    expect(
      groundedReplyMemories({
        memories: [memory("mem_1"), memory("mem_2")],
        question: "@Austin Powers @Fabia Becaus",
      }),
    ).toEqual([]);
  });

  it("never treats a mentioned name typed again as something the reply asks", () => {
    expect(
      groundedReplyMemories({
        memories: [memory("mem_1", { text: "Fabia Becaus owns billing." })],
        question: "@Fabia Becaus fabia?",
      }),
    ).toEqual([]);
  });
});
