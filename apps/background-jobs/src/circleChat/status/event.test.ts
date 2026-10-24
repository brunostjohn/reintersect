import type { CardState } from "#circleChat/cards/types";
import type { ConversationStatusEvent } from "#circleChat/status/schema";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { statusChangeFor } from "#circleChat/cards/status";
import { statusEvidenceOf } from "#circleChat/status/event";
import { BASE_MS } from "#circleChat/testFixtures";

const state = (overrides: Partial<CardState> = {}): CardState => ({
  titleText: "Pricing page launch",
  titleSource: "machine",
  phase: "discussing",
  phaseSource: "machine",
  phaseChangedAtMs: BASE_MS,
  circleStatusId: null,
  revision: 3,
  agreedMessageId: null,
  agreedAtMs: null,
  lastMessageAtMs: BASE_MS,
  createdAtMs: BASE_MS,
  decided: false,
  waitingOn: [],
  waitingOnRoom: false,
  ...overrides,
});

const nextPhase = (current: CardState, event: ConversationStatusEvent) =>
  Option.map(statusChangeFor(current, statusEvidenceOf(event, BASE_MS + 60_000)), ({ to }) => to);

describe("applyStatusEvent mapping", () => {
  it("moves through Doing and Done on pull request and Linear events", () => {
    expect(
      nextPhase(state(), { _tag: "PullRequest", reference: "github:pr:2118", state: "open" }),
    ).toEqual(Option.some("doing"));
    expect(
      nextPhase(state({ phase: "doing" }), {
        _tag: "PullRequest",
        reference: "github:pr:2118",
        state: "merged",
      }),
    ).toEqual(Option.some("done"));
    expect(
      nextPhase(state(), { _tag: "Linear", reference: "linear:REI-1", state: "in_progress" }),
    ).toEqual(Option.some("doing"));
  });

  it("never reaches Done on a run finish with no run start behind it", () => {
    expect(nextPhase(state(), { _tag: "Run", runId: "run-1", state: "started" })).toEqual(
      Option.some("doing"),
    );
    expect(
      nextPhase(state({ phase: "doing" }), { _tag: "Run", runId: "run-1", state: "succeeded" }),
    ).toEqual(Option.none());
    expect(nextPhase(state(), { _tag: "Run", runId: "run-1", state: "succeeded" })).toEqual(
      Option.none(),
    );
  });

  it("reaches Decided only through a published Decision", () => {
    expect(
      nextPhase(state({ decided: true }), { _tag: "DecisionPublished", decisionId: "decision-1" }),
    ).toEqual(Option.some("decided"));
  });

  it("turns a call's agreed item into Agreed unless work is underway", () => {
    const agreed: ConversationStatusEvent = {
      _tag: "CallAgreedItem",
      callId: "call-1",
      itemId: "item-1",
      statement: "Ship on Friday",
    };

    expect(nextPhase(state(), agreed)).toEqual(Option.some("agreed"));
    expect(nextPhase(state({ phase: "doing" }), agreed)).toEqual(Option.none());
  });

  it("leaves a newer person-set status alone", () => {
    expect(
      nextPhase(state({ phaseSource: "person", phaseChangedAtMs: BASE_MS + 120_000 }), {
        _tag: "PullRequest",
        reference: "github:pr:2118",
        state: "open",
      }),
    ).toEqual(Option.none());
  });
});
