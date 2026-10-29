import type { StoryReaderFacts } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
} from "@reintersect/effect/schema";
import { Array, HashSet } from "effect";
import { readerSignature } from "#collab/auth/access";
import { signatureHash } from "#collab/room";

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

describe("readerSignature", () => {
  const gates = [
    circleStoryGate("allHands"),
    circleStoryGate("fabiaOnly"),
    pairStoryGate(BRUNO, AUSTIN),
    pairStoryGate(FABIA, AUSTIN),
    agentChatStoryGate("brunoChat"),
    agentChatStoryGate("fabiaChat"),
    memberStoryGate(BRUNO),
    memberStoryGate(FABIA),
  ];

  it("keeps only the gates the reader passes", () => {
    expect(readerSignature({ salt: "salt", gates, facts: brunoFacts() }).gates).toStrictEqual([
      agentChatStoryGate("brunoChat"),
      circleStoryGate("allHands"),
      memberStoryGate(BRUNO),
      pairStoryGate(AUSTIN, BRUNO),
    ]);
  });

  it("is the same whatever order or repetition the gates arrive in", () => {
    const forward = readerSignature({ salt: "salt", gates, facts: brunoFacts() });
    const shuffled = readerSignature({
      salt: "salt",
      gates: [...Array.reverse(gates), circleStoryGate("allHands")],
      facts: brunoFacts(),
    });

    expect(shuffled).toStrictEqual(forward);
    expect(forward.sigHash).toBe(signatureHash({ salt: "salt", gates: forward.gates }));
  });

  it("gives readers who pass different gates different signatures", () => {
    const bruno = readerSignature({ salt: "salt", gates, facts: brunoFacts() });
    const fabia = readerSignature({
      salt: "salt",
      gates,
      facts: brunoFacts({
        memberId: FABIA,
        readableTeamIds: HashSet.make("allHands", "fabiaOnly"),
        readableAgentChatIds: HashSet.make("fabiaChat"),
      }),
    });

    expect(fabia.gates).not.toContain(memberStoryGate(BRUNO));
    expect(fabia.sigHash).not.toBe(bruno.sigHash);
  });

  it("is empty for a deactivated member", () => {
    const signature = readerSignature({
      salt: "salt",
      gates,
      facts: brunoFacts({ active: false }),
    });

    expect(signature.gates).toStrictEqual([]);
    expect(signature.sigHash).toBe(signatureHash({ salt: "salt", gates: [] }));
  });
});
