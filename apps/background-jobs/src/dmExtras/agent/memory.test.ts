import { describe, expect, it } from "@effect/vitest";
import { Effect, Ref } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { memoryAudience } from "#ai/tools/memoryAudience";
import { pairFromMembers } from "#dmExtras/pair";
import { dmAgentMemoryScopes, makeDmAgentMemoryPermissions } from "./memory.ts";

const PAIR = pairFromMembers("mem_kai", "mem_ana", "org_1");

const SHARED_CIRCLE_IDS = ["team_launch", "team_design"];

describe("dmAgentMemoryScopes", () => {
  it("grants the workspace, each shared circle and this pair's own memory, and nothing else", () => {
    expect(dmAgentMemoryScopes({ pair: PAIR, sharedCircleIds: SHARED_CIRCLE_IDS })).toStrictEqual([
      { kind: "workspace", organizationId: "org_1" },
      { kind: "circle", organizationId: "org_1", teamId: "team_launch" },
      { kind: "circle", organizationId: "org_1", teamId: "team_design" },
      { kind: "pair", organizationId: "org_1", memberAId: "mem_ana", memberBId: "mem_kai" },
    ]);
  });

  it("grants no circle when the two share none", () => {
    expect(
      dmAgentMemoryScopes({ pair: PAIR, sharedCircleIds: [] }).map(({ kind }) => kind),
    ).toStrictEqual(["workspace", "pair"]);
  });
});

describe("makeDmAgentMemoryPermissions", () => {
  it.effect("grants only scopes the pair audience itself allows", () =>
    Effect.gen(function* () {
      const permissions = yield* makeDmAgentMemoryPermissions({
        pair: PAIR,
        sharedCircleIds: SHARED_CIRCLE_IDS,
        agentMessageId: "msg_agent",
        sensitiveValues: [],
      });
      const granted = yield* Ref.get(permissions.allowedScopes);
      const audience = yield* memoryAudience.pipe(
        Effect.provideService(
          ToolAudience,
          Audience.Pair({
            memberIds: [PAIR.memberAId, PAIR.memberBId],
            allowedCircleIds: SHARED_CIRCLE_IDS,
            sourceMessageId: "msg_source",
          }),
        ),
      );

      expect(granted.filter(audience.allows)).toStrictEqual(granted);
      expect(permissions.privateConversation).toBe(false);
      expect(permissions.connectedCircle).toBe(false);
      expect(permissions.participantMemberIds).toStrictEqual(["mem_ana", "mem_kai"]);
      expect(yield* Ref.get(permissions.assistantMessageId)).toBe("msg_agent");
    }),
  );
});
