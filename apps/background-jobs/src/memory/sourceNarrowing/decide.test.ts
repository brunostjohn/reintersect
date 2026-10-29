import type { MemoryScope } from "@reintersect/agent-memory";
import type { StoryGate } from "@reintersect/effect/schema";
import type { SourceMemory, SourceReaderFacts } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { agentChatStoryGate, circleStoryGate } from "@reintersect/effect/schema";
import { HashMap, HashSet, Option } from "effect";
import { decideNarrowing } from "./decide.ts";
import { NarrowingDecision } from "./types.ts";

const ORG = "org-narrow";

const ANA = "member-ana";
const BEN = "member-ben";
const CAI = "member-cai";

const PRIVATE_CIRCLE = "circle-private";
const SOLO_CIRCLE = "circle-solo";
const PUBLIC_CIRCLE = "circle-public";
const OTHER_CIRCLE = "circle-other";
const EMPTY_CIRCLE = "circle-empty";

const CHAT = "chat-unshared";

const WORKSPACE: MemoryScope = { kind: "workspace", organizationId: ORG };

const circle = (teamId: string): MemoryScope => ({ kind: "circle", organizationId: ORG, teamId });

const member = (memberId: string): MemoryScope => ({
  kind: "member",
  organizationId: ORG,
  memberId,
});

interface FactsOptions {
  readonly circles?: ReadonlyArray<readonly [string, ReadonlyArray<string>]>;
  readonly chats?: ReadonlyArray<readonly [string, ReadonlyArray<string>, ReadonlyArray<string>]>;
}

const facts = ({ circles = [], chats = [] }: FactsOptions): SourceReaderFacts => ({
  readers: HashMap.fromIterable<StoryGate, HashSet.HashSet<string>>([
    ...circles.map(
      ([teamId, readers]) => [circleStoryGate(teamId), HashSet.fromIterable(readers)] as const,
    ),
    ...chats.map(
      ([id, readers]) => [agentChatStoryGate(id), HashSet.fromIterable(readers)] as const,
    ),
  ]),
  sharedCircleIds: HashMap.fromIterable(
    chats.map(([id, , shared]) => [agentChatStoryGate(id), shared] as const),
  ),
  activeMemberCount: 3,
});

const memory = (scope: MemoryScope, sources: ReadonlyArray<StoryGate>): SourceMemory => ({
  id: "memory-1",
  scopeKey: "unused",
  scope: Option.some(scope),
  sources,
});

const narrowTo = (teamId: string) =>
  NarrowingDecision.Narrow({ scope: { kind: "circle", organizationId: ORG, teamId } });

const PRIVATE_NOW = facts({
  circles: [
    [PRIVATE_CIRCLE, [ANA, BEN]],
    [PUBLIC_CIRCLE, [ANA, BEN, CAI]],
  ],
});

describe("decideNarrowing", () => {
  it("narrows a workspace memory from a circle that went private to that circle", () => {
    expect(
      decideNarrowing({
        memory: memory(WORKSPACE, [circleStoryGate(PRIVATE_CIRCLE)]),
        facts: PRIVATE_NOW,
      }),
    ).toStrictEqual(narrowTo(PRIVATE_CIRCLE));
  });

  it("leaves a memory already at the circle scope alone", () => {
    expect(
      decideNarrowing({
        memory: memory(circle(PRIVATE_CIRCLE), [circleStoryGate(PRIVATE_CIRCLE)]),
        facts: PRIVATE_NOW,
      }),
    ).toStrictEqual(NarrowingDecision.Keep());
  });

  it("leaves a workspace memory alone while every active member still reads its source", () => {
    expect(
      decideNarrowing({
        memory: memory(WORKSPACE, [circleStoryGate(PUBLIC_CIRCLE)]),
        facts: PRIVATE_NOW,
      }),
    ).toStrictEqual(NarrowingDecision.Keep());
  });

  it("narrows a memory with two sources to what both of them allow", () => {
    expect(
      decideNarrowing({
        memory: memory(WORKSPACE, [
          circleStoryGate(PRIVATE_CIRCLE),
          circleStoryGate(PUBLIC_CIRCLE),
        ]),
        facts: PRIVATE_NOW,
      }),
    ).toStrictEqual(narrowTo(PRIVATE_CIRCLE));
  });

  it("retires a memory whose sources share no circle that fits them both", () => {
    expect(
      decideNarrowing({
        memory: memory(WORKSPACE, [circleStoryGate(PRIVATE_CIRCLE), circleStoryGate(OTHER_CIRCLE)]),
        facts: facts({
          circles: [
            [PRIVATE_CIRCLE, [ANA, BEN]],
            [OTHER_CIRCLE, [BEN, CAI]],
          ],
        }),
      }),
    ).toStrictEqual(NarrowingDecision.Retire());
  });

  it("retires a memory from an agent chat that nobody but its owner reads now", () => {
    expect(
      decideNarrowing({
        memory: memory(circle(PRIVATE_CIRCLE), [agentChatStoryGate(CHAT)]),
        facts: facts({ circles: [[PRIVATE_CIRCLE, [ANA, BEN]]], chats: [[CHAT, [ANA], []]] }),
      }),
    ).toStrictEqual(NarrowingDecision.Retire());
  });

  it("narrows an agent chat memory to a circle the chat is still shared with", () => {
    expect(
      decideNarrowing({
        memory: memory(WORKSPACE, [agentChatStoryGate(CHAT)]),
        facts: facts({
          circles: [[SOLO_CIRCLE, [ANA]]],
          chats: [[CHAT, [ANA], [SOLO_CIRCLE]]],
        }),
      }),
    ).toStrictEqual(narrowTo(SOLO_CIRCLE));
  });

  it("never narrows into a circle with people the memory did not reach before", () => {
    expect(
      decideNarrowing({
        memory: memory(circle(SOLO_CIRCLE), [agentChatStoryGate(CHAT)]),
        facts: facts({
          circles: [
            [SOLO_CIRCLE, [ANA, CAI]],
            [PRIVATE_CIRCLE, [ANA, BEN]],
          ],
          chats: [[CHAT, [ANA, BEN], [PRIVATE_CIRCLE]]],
        }),
      }),
    ).toStrictEqual(NarrowingDecision.Retire());
  });

  it("picks the widest circle that fits and skips one nobody reads", () => {
    expect(
      decideNarrowing({
        memory: memory(WORKSPACE, [agentChatStoryGate(CHAT)]),
        facts: facts({
          circles: [
            [SOLO_CIRCLE, [ANA]],
            [PRIVATE_CIRCLE, [ANA, BEN]],
            [EMPTY_CIRCLE, []],
          ],
          chats: [[CHAT, [ANA, BEN], [EMPTY_CIRCLE, SOLO_CIRCLE, PRIVATE_CIRCLE]]],
        }),
      }),
    ).toStrictEqual(narrowTo(PRIVATE_CIRCLE));
  });

  it("never touches a member or pair memory, even once its people can't read the source", () => {
    expect(
      decideNarrowing({
        memory: memory(member(CAI), [circleStoryGate(PRIVATE_CIRCLE)]),
        facts: PRIVATE_NOW,
      }),
    ).toStrictEqual(NarrowingDecision.Keep());
    expect(
      decideNarrowing({
        memory: memory({ kind: "pair", organizationId: ORG, memberAId: BEN, memberBId: CAI }, [
          circleStoryGate(PRIVATE_CIRCLE),
        ]),
        facts: PRIVATE_NOW,
      }),
    ).toStrictEqual(NarrowingDecision.Keep());
  });

  it("keeps a memory whose sources are gone or unknown", () => {
    expect(
      decideNarrowing({
        memory: memory(WORKSPACE, [agentChatStoryGate(CHAT)]),
        facts: PRIVATE_NOW,
      }),
    ).toStrictEqual(NarrowingDecision.Keep());
  });
});
