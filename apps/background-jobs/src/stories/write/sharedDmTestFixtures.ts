import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { dmWindowSourceKey, memberStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import { paragraph, privateSection, storyDocJson, text } from "@reintersect/story-doc/testing";
import { Array, Effect, Order } from "effect";
import { seedAccessWorld } from "#stories/access/testFixtures";
import { seedStory } from "#stories/assign/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";

export const SHARED_DM_PAIR = pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);

export const SHARED_DM_MEMBER = memberStoryGate(BRUNO_MEMBER_ID);

const SEEDED_AT = new Date("2026-10-20T09:00:00.000Z");

const [PAIR_A, PAIR_B] = Array.sort([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], Order.string);

interface DmWindowSeed {
  readonly storyId: string;
  readonly otherMemberId: string;
  readonly firstMessageId: string;
}

const dmWindowSource = ({ storyId, otherMemberId, firstMessageId }: DmWindowSeed) => ({
  storyId,
  organizationId: REINTERSECT_ORG_ID,
  kind: "dmWindow" as const,
  sourceKey: dmWindowSourceKey({ memberId: BRUNO_MEMBER_ID, otherMemberId, firstMessageId }),
  dmFirstMessageId: firstMessageId,
  assignedBy: "machine" as const,
  assignedRule: "cluster" as const,
  occurredAt: SEEDED_AT,
  lastActivityAt: SEEDED_AT,
});

export const seedSharedDmStory = Effect.fn("stories.write.test.seedSharedDmStory")(function* (
  storyId: string,
) {
  const db = yield* PrismaService;
  const memory = yield* makeStoryCollabClientMemory;

  yield* seedAccessWorld;
  yield* seedStory(storyId, { startedAt: SEEDED_AT, lastActivityAt: SEEDED_AT });
  yield* db.storySource.createMany({
    data: [
      {
        ...dmWindowSource({
          storyId,
          otherMemberId: FABIA_MEMBER_ID,
          firstMessageId: "dm-pair-first",
        }),
        dmMemberAId: PAIR_A,
        dmMemberBId: PAIR_B,
        gateKind: "pair",
        gateKey: SHARED_DM_PAIR,
        gatePairAId: PAIR_A,
        gatePairBId: PAIR_B,
      },
      {
        ...dmWindowSource({
          storyId,
          otherMemberId: BRUNO_MEMBER_ID,
          firstMessageId: "dm-self-first",
        }),
        gateKind: "member",
        gateKey: SHARED_DM_MEMBER,
        gateMemberId: BRUNO_MEMBER_ID,
      },
    ],
  });
  yield* memory.seed({
    storyId,
    doc: storyDocJson(
      "Onboarding",
      paragraph("p1", text("Onboarding starts with a trial.")),
      privateSection(
        { blockId: "s1", gate: SHARED_DM_PAIR },
        paragraph("s1p", text("Value comes before billing.")),
      ),
      privateSection(
        { blockId: "s2", gate: SHARED_DM_MEMBER },
        paragraph("s2p", text("The paywall waits for the first summary.")),
      ),
    ),
  });

  return memory;
});

export const blockLine = (rendered: string, blockId: string) =>
  Array.findFirst(rendered.split("\n"), (line) => line.startsWith(`${blockId} · `));
