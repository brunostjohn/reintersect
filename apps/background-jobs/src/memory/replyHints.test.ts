import type { RetrievedMemory } from "@reintersect/agent-memory";
import type { ReplyHintDecision } from "#memory/replyHints";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AiObservability } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, HashMap, Layer } from "effect";
import { vi } from "vitest";
import { buildReplyHint, groundedReplyMemories, replyHintCitations } from "#memory/replyHints";

const model = vi.hoisted(() => ({ prompt: "" }));

vi.mock("#ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("#ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    generateText: ({ prompt }: { readonly prompt: string }) =>
      EffectRuntime.sync(() => {
        model.prompt = prompt;

        return { text: "NO_ANSWER" };
      }),
  };
});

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
  it.each(["How long is it?", "How long?", "What about it?", "How soon?"])(
    "uses nearby subject words for the follow-up %s",
    (question) => {
      const digest = memory("digest", { text: "Digest windows are four hours." });

      expect(
        groundedReplyMemories({
          memories: [digest],
          question,
          groundingText: "Mira: The digest window settings changed.",
        }),
      ).toEqual([digest]);
    },
  );

  it("does not borrow context for a stopword-only question without a referent", () => {
    expect(
      groundedReplyMemories({
        memories: [memory("digest", { text: "Digest windows are four hours." })],
        question: "Anyone know?",
        groundingText: "Mira: The digest window settings changed.",
      }),
    ).toEqual([]);
  });

  it("does not ground a concrete new question on an unrelated conversation opener", () => {
    expect(
      groundedReplyMemories({
        memories: [memory("digest", { text: "Digest windows are four hours." })],
        question: "Who owns the pricing rollout?",
        groundingText: "Digest windows",
      }),
    ).toEqual([]);
  });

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

  it("answers from what a company quoted and promised on an earlier call", () => {
    const callSource = {
      kind: "call" as const,
      permalink: `${appUrl}/circles/sales/conversation/post-7/call/call-3/summary?segment=12`,
      label: "Call · Northwind pricing · 4:12",
    };
    const quoted = memory("mem_price", {
      text: "Northwind said price per seat is $18 per month",
      tag: "counterpart_fact",
      sources: [callSource],
    });
    const promised = memory("mem_soc2", {
      kind: "commitment",
      text: "Alex (Northwind) will send the SOC 2 report",
      tag: "counterpart_promise",
      sources: [callSource],
    });

    expect(
      groundedReplyMemories({
        memories: [quoted, promised],
        question: "What price per seat did Northwind give us, and is the SOC 2 report coming?",
      }),
    ).toEqual([quoted, promised]);
    expect(
      replyHintCitations({
        decisions: HashMap.empty<string, ReplyHintDecision>(),
        keys: ["m:mem_price", "m:mem_soc2"],
        memories: [quoted, promised],
      }),
    ).toMatchObject([
      { kind: "memory", memoryId: "mem_price", permalink: callSource.permalink },
      { kind: "memory", memoryId: "mem_soc2", memoryKind: "commitment" },
    ]);
  });
});

describe("buildReplyHint", () => {
  it.effect("gives the model the meaning of a custom emoji in the reply", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "emoji-1",
          name: "shipitnow",
          activeName: "shipitnow",
          meaning: "the release freeze",
          caption: null,
          deletedAt: null,
        },
      ]),
    );

    return Effect.gen(function* () {
      const hint = yield* buildReplyHint({
        memories: [memory("mem_1", { text: "The freeze window before a release is four hours." })],
        orgId: ORGANIZATION_ID,
        question: "How long is the :shipitnow: freeze window?",
        teamId: "team-1",
      });

      expect(hint.status).toBe("none");
      expect(model.prompt).toContain("## Custom emoji\n");
      expect(model.prompt).toContain("\n:shipitnow: the release freeze");
      expect(findMany).toHaveBeenCalledTimes(1);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(PrismaService, { customEmoji: { findMany } } as never),
          Layer.succeed(AiObservability, {} as never),
          Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
        ),
      ),
    );
  });
});
