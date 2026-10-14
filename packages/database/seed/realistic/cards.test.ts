import type { PhaseOp } from "./types";
import { QUIET_AFTER } from "@reintersect/chat-structuring/status";
import { Duration, Option } from "effect";
import { describe, expect, it } from "vitest";
import { foldCard, openCard } from "./cards";

const phase = (
  atMs: number,
  toPhase: PhaseOp["toPhase"],
  extra: Partial<PhaseOp> = {},
): PhaseOp => ({
  kind: "phase",
  key: "c",
  atMs,
  toPhase,
  source: "machine",
  actorMemberId: null,
  evidenceAt: atMs,
  why: `to ${toPhase}`,
  waitingOnMemberIds: [],
  changeId: `x${atMs}`,
  ...extra,
});

const agreement = (atMs: number) => ({
  kind: "agreement" as const,
  key: "c",
  atMs,
  statement: "Ship on Tuesday",
  messageId: "m1",
  evidenceMessageIds: ["m1", "m2"],
  score: 0.7,
});

const card = openCard("c", 0, 1000);

describe("foldCard", () => {
  it("records Agreed with its statement, score and time", () => {
    const folded = foldCard(card, [phase(100, "agreed"), agreement(100)]);

    expect(folded.phase).toBe("agreed");
    expect(folded.agreedAt).toBe(100);
    expect(folded.agreedStatement).toBe("Ship on Tuesday");
    expect(folded.agreedProposalScore).toBe(0.7);
    expect(folded.history).toHaveLength(1);
  });

  it("keeps an agreement through Waiting on and returns to it without restamping", () => {
    const folded = foldCard(card, [
      phase(100, "agreed"),
      agreement(100),
      phase(200, "waiting", { waitingOnMemberIds: ["bruno"] }),
      phase(300, "agreed"),
    ]);

    expect(folded.phase).toBe("agreed");
    expect(folded.agreedAt).toBe(100);
    expect(folded.agreedStatement).toBe("Ship on Tuesday");
    expect(folded.waiting).toEqual([]);
  });

  it("tracks who is waited on and since when", () => {
    const folded = foldCard(card, [
      phase(200, "waiting", { waitingOnMemberIds: ["bruno", "bruno"] }),
    ]);

    expect(folded.waiting).toEqual([{ memberId: "bruno", since: 200 }]);
    expect(folded.waitingWhy).toBe("to waiting");
  });

  it("forgets the agreement when the conversation moves on", () => {
    const folded = foldCard(card, [phase(100, "agreed"), agreement(100), phase(200, "doing")]);

    expect(folded.agreedStatement).toBeNull();
    expect(folded.agreedAt).toBe(100);
  });

  it("refuses Decided without a decision and accepts it with one", () => {
    expect(foldCard(card, [phase(100, "decided")]).phase).toBe("discussing");

    const decided = foldCard(card, [
      phase(100, "agreed"),
      agreement(100),
      { kind: "decision", key: "c", atMs: 200, decisionId: "d1", title: "", actorMemberId: null },
    ]);

    expect(decided.phase).toBe("decided");
    expect(decided.decisions[0]?.title).toBe("Ship on Tuesday");
  });

  it("lets a person-set status win over older machine evidence", () => {
    const folded = foldCard(card, [
      phase(100, "agreed", { source: "person", actorMemberId: "fabia" }),
      phase(150, "discussing", { evidenceAt: 90 }),
    ]);

    expect(folded.phase).toBe("agreed");
    expect(folded.phaseSource).toBe("person");
  });

  it("skips repeated machine changes", () => {
    expect(foldCard(card, [phase(100, "doing"), phase(200, "doing")]).history).toHaveLength(1);
  });

  it("goes Quiet only after idling past QUIET_AFTER and never from Doing", () => {
    const idleAt = 1000 + Duration.toMillis(QUIET_AFTER);
    const sweep = (atMs: number) => ({ kind: "sweep" as const, key: "c", atMs, changeId: "q" });

    expect(foldCard(card, [sweep(idleAt - 1)]).phase).toBe("discussing");
    expect(foldCard(card, [sweep(idleAt)]).phase).toBe("quiet");
    expect(foldCard(card, [phase(100, "doing"), sweep(idleAt)]).phase).toBe("doing");
  });

  it("titles the card from machine updates until a person renames it", () => {
    const update = (atMs: number, title: string) => ({
      kind: "update" as const,
      key: "c",
      atMs,
      titleText: Option.some(title),
      whereStands: Option.none<string>(),
    });
    const folded = foldCard(card, [
      update(100, "Launch slot"),
      { kind: "rename", key: "c", atMs: 200, title: "PH launch plan" },
      update(300, "Launch timing"),
    ]);

    expect(folded.titleText).toBe("PH launch plan");
    expect(folded.titleSource).toBe("person");
    expect(folded.revision).toBe(2);
  });
});
