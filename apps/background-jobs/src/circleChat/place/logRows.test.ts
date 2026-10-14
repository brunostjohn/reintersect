import type { ScoredTarget } from "@reintersect/chat-structuring/scorer";
import type { LogRowsContext } from "#circleChat/place/logRows";
import type { PipelineRun } from "#circleChat/types";
import { describe, expect, it } from "@effect/vitest";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { Option } from "effect";
import { UNPRICED_CALL_USD } from "#circleChat/constants";
import { reasonRows, runRows, SOURCE_EXCLUDED, shadowRows } from "#circleChat/place/logRows";
import { STRUCTURING_ASSIGN_PROMPT_VERSION } from "#circleChat/prompts/assign";
import { candidateCard, placement } from "#circleChat/testFixtures";

const context: LogRowsContext = {
  teamId: "team-1",
  requestKey: "structure-chat-place-team-1-1",
  pass: "place",
  cards: [
    candidateCard({ id: "post-a" }),
    candidateCard({ id: "post-b", candidateSource: "retrieved", retrievalRank: 0 }),
  ],
  targets: [
    { messageId: "m-1", filing: "pending" },
    { messageId: "m-2", filing: "pending" },
    { messageId: "m-3", filing: "pending" },
  ],
};

const frontier: PipelineRun = {
  pipeline: "frontier",
  call: {
    provider: "openrouter",
    model: Option.some("openai/gpt-6.1-sol"),
    promptVersion: Option.some(STRUCTURING_ASSIGN_PROMPT_VERSION),
    costUsd: Option.some(0.03),
    latencyMs: 4200,
    fallbackReason: Option.none(),
  },
  result: {
    placements: [
      placement({
        messageId: "m-1",
        conversation: "new:N1",
        confidence: 0.82,
        batch: Option.some({
          batchId: "structure-chat-place-team-1-1",
          position: Option.some(0),
          inBatchRef: Option.none(),
        }),
      }),
      placement({ messageId: "m-2", conversation: "post-b", confidence: 0.55, provisional: true }),
    ],
    escalated: ["m-2", "m-3"],
  },
  newConversations: [{ key: "N1", titleHint: "Dark mode emails" }],
  failedIds: ["m-3"],
  trace: {
    answers: new Map([
      ["m-1", { conversation: "new:N1", confidence: 0.82 }],
      ["m-2", { conversation: "post-a", confidence: 0.55 }],
    ]),
    calls: [
      {
        call: "initial",
        provider: "openrouter",
        model: "openai/gpt-6.1-sol",
        outcome: "answered",
        answer: {
          assignments: [
            {
              message: "M9",
              conversation: "C1",
              confidence: 0.9,
              promise: "none",
              promiseConfidence: 0.9,
            },
          ],
          newConversations: [],
        },
        errors: ["M9 isn't in the list to place"],
        costUsd: 0.01,
      },
      {
        call: "repair",
        provider: "openrouter",
        model: "openai/gpt-6.1-sol",
        outcome: "malformed",
        answer: null,
        errors: [],
        costUsd: UNPRICED_CALL_USD,
      },
    ],
    scored: new Map(),
  },
};

describe("runRows", () => {
  it("writes one logged primary row per target before apply", () => {
    const rows = runRows({
      context,
      run: frontier,
      role: "primary",
      decisions: new Map([["m-1", "place"]]),
    });

    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      messageId: "m-1",
      role: "primary",
      pass: "place",
      pipeline: "frontier",
      provider: "openrouter",
      model: "openai/gpt-6.1-sol",
      promptVersion: STRUCTURING_ASSIGN_PROMPT_VERSION,
      contractVersion: STRUCTURING_CONTRACT_VERSION,
      chosen: "new:N1",
      confidence: 0.82,
      provisional: false,
      outcome: "logged",
      filing: "pending",
      batchId: context.requestKey,
      batchPosition: 0,
      tier: null,
      costUsd: 0.01,
      latencyMs: 4200,
    });
    expect(JSON.parse(rows[0]?.candidates ?? "[]")).toEqual([
      { candidate: "post-a", candidateSource: "live", retrievalRank: null },
      { candidate: "post-b", candidateSource: "retrieved", retrievalRank: 0 },
      { candidate: "new:N1", candidateSource: "new", titleHint: "Dark mode emails" },
    ]);
    expect(rows[1]).toMatchObject({ chosen: "post-b", provisional: true, outcome: "logged" });
    expect(rows[2]).toMatchObject({ chosen: null, confidence: null, outcome: "failed" });
  });

  it("keeps the rule, the raw answer before the reply prior, the move and every model call", () => {
    const rows = runRows({
      context,
      run: frontier,
      role: "primary",
      decisions: new Map([["m-2", "hold"]]),
    });

    expect(rows[1]).toMatchObject({
      rule: "frontier",
      chosen: "post-b",
      rawChosen: "post-a",
      rawConfidence: 0.55,
      moveDecision: "hold",
    });
    expect(rows[2]).toMatchObject({ rule: null, rawChosen: null, moveDecision: null });
    expect(JSON.parse(rows[0]?.calls ?? "null")).toEqual([
      expect.objectContaining({ call: "initial", errors: ["M9 isn't in the list to place"] }),
      expect.objectContaining({ call: "repair", outcome: "malformed", costUsd: UNPRICED_CALL_USD }),
    ]);
  });

  it("merges the cascade's score and features into each candidate it scored", () => {
    const [row] = runRows({
      context,
      run: {
        ...frontier,
        pipeline: "cascade",
        trace: {
          answers: new Map(),
          calls: [],
          scored: new Map<string, ScoredTarget>([
            [
              "m-1",
              {
                messageId: "m-1",
                acts: { messageId: "m-1", acts: ["question"], addressedTo: [], confidence: 0.7 },
                candidates: [
                  { candidate: "post-a", kind: "Card", score: 0.6, features: { lexical: 0.4 } },
                  { candidate: "smalltalk", kind: "Smalltalk", score: 0.1, features: { short: 1 } },
                ],
              },
            ],
          ]),
        },
      },
      role: "shadow",
      decisions: new Map(),
    });

    expect(JSON.parse(row?.calls ?? "null")).toBeNull();
    expect(JSON.parse(row?.candidates ?? "[]")).toEqual([
      {
        candidate: "post-a",
        candidateSource: "live",
        retrievalRank: null,
        score: 0.6,
        features: { lexical: 0.4 },
      },
      { candidate: "post-b", candidateSource: "retrieved", retrievalRank: 0 },
      { candidate: "smalltalk", candidateSource: "smalltalk", score: 0.1, features: { short: 1 } },
      { candidate: "new:N1", candidateSource: "new", titleHint: "Dark mode emails" },
    ]);
  });

  it("marks a confirmed label applied and records the call's fallback", () => {
    const [row] = runRows({
      context,
      run: {
        ...frontier,
        call: { ...frontier.call, fallbackReason: Option.some("reintersect-ml_unavailable") },
      },
      role: "primary",
      decisions: new Map([["m-1", "confirm"]]),
    });

    expect(row).toMatchObject({
      outcome: "applied",
      fallbackReason: "reintersect-ml_unavailable",
    });
  });

  it("stamps cascade rows with their tier and the rules and scorer versions", () => {
    const [row] = runRows({
      context,
      run: {
        ...frontier,
        pipeline: "cascade",
        call: {
          ...frontier.call,
          provider: "rules",
          model: Option.none(),
          promptVersion: Option.none(),
          costUsd: Option.none(),
        },
        result: {
          placements: [
            placement({ messageId: "m-1", conversation: "post-a", source: "tier0:inlineReply" }),
          ],
          escalated: [],
        },
      },
      role: "shadow",
      decisions: new Map(),
    });

    expect(row).toMatchObject({
      role: "shadow",
      tier: 0,
      rulesVersion: RULES_VERSION,
      promptVersion: null,
      outcome: "logged",
    });
  });

  it("stamps a tier 2 cascade row with the assign prompt version as well", () => {
    const [row] = runRows({
      context,
      run: {
        ...frontier,
        pipeline: "cascade",
        result: {
          placements: [
            placement({ messageId: "m-1", conversation: "post-a", source: "tier2:assign" }),
          ],
          escalated: [],
        },
      },
      role: "shadow",
      decisions: new Map(),
    });

    expect(row).toMatchObject({
      role: "shadow",
      pipeline: "cascade",
      tier: 2,
      rulesVersion: RULES_VERSION,
      promptVersion: STRUCTURING_ASSIGN_PROMPT_VERSION,
      outcome: "logged",
    });
  });
});

describe("shadowRows and reasonRows", () => {
  it("logs an unavailable shadow and an excluded source without failing anything", () => {
    expect(shadowRows(context, { _tag: "Unavailable", pipeline: "frontier" })[0]).toMatchObject({
      role: "shadow",
      pipeline: "frontier",
      outcome: "unavailable",
    });
    expect(
      reasonRows(context, {
        pipeline: "frontier",
        outcome: "logged",
        fallbackReason: SOURCE_EXCLUDED,
      })[0],
    ).toMatchObject({
      role: "primary",
      outcome: "logged",
      chosen: null,
      fallbackReason: SOURCE_EXCLUDED,
    });
  });
});
