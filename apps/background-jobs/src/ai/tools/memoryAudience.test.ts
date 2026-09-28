import type { MemoryScope } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Audience, ToolAudience } from "./audience";
import { memoryAudience } from "./memoryAudience";

const ORG_ID = "org-1";

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: ORG_ID };
const MEMBER_SCOPE: MemoryScope = { kind: "member", organizationId: ORG_ID, memberId: "member-1" };
const CIRCLE_SCOPE: MemoryScope = { kind: "circle", organizationId: ORG_ID, teamId: "circle-1" };

const IN_CIRCLE = Effect.provideService(
  ToolAudience,
  Audience.Circle({
    allowedCircleIds: ["circle-1"],
    circleId: "circle-1",
    sourcePostId: "post-1",
    sourceReplyId: Option.none(),
  }),
);

describe("memoryAudience", () => {
  it.effect("allows only the audience's circle and the workspace, and hides sources", () =>
    Effect.gen(function* () {
      const inCircle = yield* memoryAudience.pipe(IN_CIRCLE);
      const asCaller = yield* memoryAudience;
      const repository: MemoryScope = {
        kind: "repository",
        organizationId: ORG_ID,
        repositoryId: "904812",
        repositoryFullName: null,
      };
      const scopes = [
        WORKSPACE_SCOPE,
        CIRCLE_SCOPE,
        { ...CIRCLE_SCOPE, teamId: "circle-2" },
        MEMBER_SCOPE,
        repository,
      ];

      expect(scopes.filter(inCircle.allows)).toStrictEqual([WORKSPACE_SCOPE, CIRCLE_SCOPE]);
      expect(scopes.filter(asCaller.allows)).toStrictEqual(scopes);
      expect(inCircle.sources).toBe("omit");
      expect(asCaller.sources).toBe("include");
    }),
  );
});
