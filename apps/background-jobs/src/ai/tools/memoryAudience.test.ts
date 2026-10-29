import type { MemoryScope, MemoryScopeCircle } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Audience, ChatReaders, ToolAudience } from "./audience";
import { circleScopeRefusal, memoryAudience } from "./memoryAudience";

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

const IN_SHARED_CHAT = Effect.provideService(
  ChatReaders,
  Option.some({
    conversationId: "conversation-1",
    organizationId: ORG_ID,
    memberIds: ["member-1", "member-2"],
    circleIds: ["circle-1"],
  }),
);

describe("memoryAudience in a shared agent chat", () => {
  it.effect("keeps the caller's granted scopes and hides where each fact was learned", () =>
    Effect.gen(function* () {
      const shared = yield* memoryAudience.pipe(IN_SHARED_CHAT);
      const scopes = [WORKSPACE_SCOPE, CIRCLE_SCOPE];

      expect(scopes.filter(shared.allows)).toStrictEqual(scopes);
      expect(shared.readable(scopes)).toStrictEqual(scopes);
      expect(shared.sources).toBe("omit");
      expect((yield* memoryAudience).sources).toBe("include");
    }),
  );
});

const PUBLIC_SCOPE: MemoryScopeCircle = {
  kind: "circle",
  organizationId: ORG_ID,
  teamId: "circle-public",
};

const PRIVATE_SCOPE: MemoryScope = { ...CIRCLE_SCOPE, teamId: "circle-private" };

const IN_CIRCLE_WITH_PUBLIC = Audience.Circle({
  allowedCircleIds: ["circle-1"],
  circleId: "circle-1",
  sourcePostId: "post-1",
  sourceReplyId: Option.none(),
  publicMemoryScopes: [PUBLIC_SCOPE],
});

describe("memoryAudience with public circles", () => {
  it.effect("reads the public circles it was handed beside its own circle and the workspace", () =>
    Effect.gen(function* () {
      const inCircle = yield* memoryAudience.pipe(
        Effect.provideService(ToolAudience, IN_CIRCLE_WITH_PUBLIC),
      );
      const scopes = [WORKSPACE_SCOPE, CIRCLE_SCOPE, PUBLIC_SCOPE, PRIVATE_SCOPE, MEMBER_SCOPE];

      expect(scopes.filter(inCircle.allows)).toStrictEqual([
        WORKSPACE_SCOPE,
        CIRCLE_SCOPE,
        PUBLIC_SCOPE,
      ]);
      expect(inCircle.readable([CIRCLE_SCOPE, WORKSPACE_SCOPE, MEMBER_SCOPE])).toStrictEqual([
        CIRCLE_SCOPE,
        WORKSPACE_SCOPE,
        PUBLIC_SCOPE,
      ]);
      expect(Option.getOrNull(inCircle.publicCircle("circle-public"))).toStrictEqual(PUBLIC_SCOPE);
      expect(Option.getOrNull(inCircle.publicCircle("circle-private"))).toBeNull();
      expect(Option.getOrNull(inCircle.publicCircle(undefined))).toBeNull();
      expect(inCircle.sources).toBe("omit");
    }),
  );

  it.effect("adds nothing to a circle handed no public circles, nor to the caller", () =>
    Effect.gen(function* () {
      const inCircle = yield* memoryAudience.pipe(IN_CIRCLE);
      const asCaller = yield* memoryAudience;
      const granted = [CIRCLE_SCOPE, WORKSPACE_SCOPE, MEMBER_SCOPE];

      expect(inCircle.readable(granted)).toStrictEqual([CIRCLE_SCOPE, WORKSPACE_SCOPE]);
      expect(inCircle.allows(PUBLIC_SCOPE)).toBe(false);
      expect(Option.isNone(inCircle.publicCircle("circle-public"))).toBe(true);
      expect(asCaller.readable(granted)).toStrictEqual(granted);
    }),
  );

  it("still refuses a public circle as somewhere to write", () => {
    expect(
      Option.getOrNull(
        circleScopeRefusal({
          audience: IN_CIRCLE_WITH_PUBLIC,
          circleId: "circle-public",
          scope: "circle",
        }),
      ),
    ).toBe("circleOutsideCircle");
  });
});

const PAIR = Audience.Pair({
  memberIds: ["member-1", "member-2"],
  allowedCircleIds: ["circle-1"],
  sourceMessageId: "message-1",
});

const PAIR_SCOPE: MemoryScope = {
  kind: "pair",
  organizationId: ORG_ID,
  memberAId: "member-1",
  memberBId: "member-2",
};

describe("memoryAudience for a pair", () => {
  it.effect(
    "allows the pair's own memory, the workspace and shared circles, and hides sources",
    () =>
      Effect.gen(function* () {
        const inPair = yield* memoryAudience.pipe(Effect.provideService(ToolAudience, PAIR));
        const scopes: ReadonlyArray<MemoryScope> = [
          WORKSPACE_SCOPE,
          CIRCLE_SCOPE,
          { ...CIRCLE_SCOPE, teamId: "circle-2" },
          MEMBER_SCOPE,
          { ...MEMBER_SCOPE, memberId: "member-2" },
          {
            kind: "repository",
            organizationId: ORG_ID,
            repositoryId: "904812",
            repositoryFullName: null,
          },
          PAIR_SCOPE,
          { ...PAIR_SCOPE, memberBId: "member-3" },
          { ...PAIR_SCOPE, memberAId: "member-0" },
        ];

        expect(scopes.filter(inPair.allows)).toStrictEqual([
          WORKSPACE_SCOPE,
          CIRCLE_SCOPE,
          PAIR_SCOPE,
        ]);
        expect(inPair.sources).toBe("omit");
      }),
  );

  it.effect("matches the pair's memory whichever order the two members are given in", () =>
    Effect.gen(function* () {
      const reversed = yield* memoryAudience.pipe(
        Effect.provideService(
          ToolAudience,
          Audience.Pair({
            memberIds: ["member-2", "member-1"],
            allowedCircleIds: [],
            sourceMessageId: "message-1",
          }),
        ),
      );

      expect(reversed.allows(PAIR_SCOPE)).toBe(true);
      expect(reversed.allows(CIRCLE_SCOPE)).toBe(false);
    }),
  );
});

describe("circleScopeRefusal for a pair", () => {
  it("refuses personal and repository memory and any circle the two do not share", () => {
    const refusalFor = (scope: string, circleId: string | undefined) =>
      Option.getOrNull(circleScopeRefusal({ audience: PAIR, circleId, scope }));

    expect(refusalFor("personal", undefined)).toBe("personalInPair");
    expect(refusalFor("repository", undefined)).toBe("repositoryInPair");
    expect(refusalFor("circle", "circle-2")).toBe("circleOutsidePair");
    expect(refusalFor("circle", "circle-1")).toBeNull();
    expect(refusalFor("workspace", undefined)).toBeNull();
  });
});
