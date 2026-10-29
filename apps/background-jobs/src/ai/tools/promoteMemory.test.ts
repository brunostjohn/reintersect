import type { MemoryScope } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import {
  AgentMemory,
  MemoryAlreadyInScopeError,
  MemoryNotFoundError,
} from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { Audience, ChatReaders, ToolAudience } from "#ai/tools/audience";
import {
  AgentConversationContext,
  EMPTY_AGENT_TURN_MEMORY_RECORD,
} from "#ai/tools/conversationContext";
import { MEMORY_POLICY_GUIDANCE } from "#ai/tools/memoryLib";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { PROMOTE_GUIDANCE, PromoteMemoryLive } from "./promoteMemory";

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: USER.orgId };

const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: USER.orgId,
  teamId: "circle-1",
};

const ROLE_FACT = {
  kind: "decision" as const,
  text: "Bruno St John owns billing for Reintersect.",
  aboutMemberId: null,
};

interface MemoryRowStub {
  readonly kind: string;
  readonly text: string;
  readonly aboutMemberId: string | null;
}

interface StubOptions {
  allowed?: ReadonlyArray<MemoryScope>;
  connectedCircle?: boolean;
  row?: MemoryRowStub | null;
  rescope?: ReturnType<typeof vi.fn>;
}

const makeStubs = ({
  allowed = [WORKSPACE_SCOPE, CIRCLE_SCOPE] as ReadonlyArray<MemoryScope>,
  connectedCircle = false,
  row = ROLE_FACT as MemoryRowStub | null,
  rescope = vi.fn(() =>
    Effect.succeed({
      kind: "decision",
      memoryId: "memory-1",
      previousScope: { kind: "member", organizationId: USER.orgId, memberId: USER.memberId },
      scope: WORKSPACE_SCOPE,
      text: ROLE_FACT.text,
    }),
  ),
}: StubOptions = {}) =>
  Effect.gen(function* () {
    const capture = vi.fn(() => Effect.void);
    const scheduleMemorySync = vi.fn(() => Effect.void);
    const scheduleProfileRefresh = vi.fn(() => Effect.void);
    const allowedScopes = yield* Ref.make(allowed);
    const turnRecord = yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD);
    const assistantMessageId = yield* Ref.make("assistant-1");
    const attributionMemberId = yield* Ref.make<string | undefined>(undefined);

    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, USER),
      Layer.succeed(PrismaService, {
        agentMemory: { findFirst: () => Effect.succeed(row) },
        member: { count: () => Effect.succeed(2) },
      } as never),
      Layer.succeed(AgentMemory, { rescope } as never),
      Layer.succeed(AnalyticsService, { forSubject: () => ({ capture }) } as never),
      Layer.succeed(SearchSyncScheduler, { scheduleMemorySync } as never),
      Layer.succeed(MemoryScheduling, { ...memorySchedulingNoop, scheduleProfileRefresh }),
      Layer.succeed(AgentConversationContext, {
        conversationId: "conversation-1",
        todoSemaphore: yield* Effect.makeSemaphore(1),
        memory: {
          allowedScopes,
          privateConversation: true,
          participantMemberIds: [USER.memberId],
          triggeringUserMessageId: "user-message-1",
          assistantMessageId,
          attributionMemberId,
          record: turnRecord,
          sensitiveValues: [],
          connectedCircle,
          codingEnabled: false,
          repositories: [],
        },
      }),
    );

    return { capture, layer, rescope, scheduleMemorySync, scheduleProfileRefresh };
  });

describe("PromoteMemory", () => {
  it.effect("moves the fact to the workspace, stamps its subject and reports the new scope", () =>
    Effect.gen(function* () {
      const { capture, layer, rescope, scheduleMemorySync, scheduleProfileRefresh } =
        yield* makeStubs();

      const result = yield* PromoteMemoryLive({ memoryId: "memory-1", scope: "workspace" }).pipe(
        Effect.provide(layer),
      );

      expect(result).toStrictEqual({ promoted: true, scope: "workspace", circleId: undefined });
      expect(rescope).toHaveBeenCalledWith({
        aboutMemberId: USER.memberId,
        memoryId: "memory-1",
        scope: WORKSPACE_SCOPE,
        subject: { memberId: USER.memberId, orgId: USER.orgId, userId: USER.userId },
      });
      expect(scheduleMemorySync).toHaveBeenCalledWith("memory-1");
      expect(scheduleProfileRefresh.mock.calls).toStrictEqual([
        [{ bypassThrottle: true, organizationId: USER.orgId, scopeKey: `member:${USER.memberId}` }],
        [{ bypassThrottle: true, organizationId: USER.orgId, scopeKey: `workspace:${USER.orgId}` }],
      ]);
      expect(capture).toHaveBeenCalledWith("memory_promoted", {
        kind: "decision",
        from_scope: "member",
        to_scope: "workspace",
        source: "agent",
      });
    }),
  );

  it.effect("moves nothing in a conversation shared with a connected circle", () =>
    Effect.gen(function* () {
      const { layer, rescope } = yield* makeStubs({
        allowed: [CIRCLE_SCOPE],
        connectedCircle: true,
      });

      const refused = yield* PromoteMemoryLive({
        memoryId: "memory-1",
        scope: "circle",
        circleId: "circle-1",
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(refused.guidance).toBe(MEMORY_POLICY_GUIDANCE.connectedCircleWrite);
      expect(rescope).not.toHaveBeenCalled();
    }),
  );

  it.effect("moves the fact to a Circle the person belongs to and echoes it back", () =>
    Effect.gen(function* () {
      const { layer, rescope, scheduleProfileRefresh } = yield* makeStubs({
        rescope: vi.fn(() =>
          Effect.succeed({
            kind: "decision",
            memoryId: "memory-1",
            previousScope: { kind: "member", organizationId: USER.orgId, memberId: USER.memberId },
            scope: CIRCLE_SCOPE,
            text: ROLE_FACT.text,
          }),
        ),
      });

      const result = yield* PromoteMemoryLive({
        memoryId: "memory-1",
        scope: "circle",
        circleId: "circle-1",
      }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({ promoted: true, scope: "circle", circleId: "circle-1" });
      expect(rescope).toHaveBeenCalledWith(expect.objectContaining({ scope: CIRCLE_SCOPE }));
      expect(scheduleProfileRefresh.mock.calls).toStrictEqual([
        [{ bypassThrottle: true, organizationId: USER.orgId, scopeKey: `member:${USER.memberId}` }],
        [{ bypassThrottle: true, organizationId: USER.orgId, scopeKey: "circle:circle-1" }],
      ]);
    }),
  );

  it.effect("keeps the subject the fact already carries", () =>
    Effect.gen(function* () {
      const { layer, rescope } = yield* makeStubs({
        row: { ...ROLE_FACT, aboutMemberId: "member-2" },
      });

      yield* PromoteMemoryLive({ memoryId: "memory-1", scope: "workspace" }).pipe(
        Effect.provide(layer),
      );

      expect(rescope).toHaveBeenCalledWith(expect.objectContaining({ aboutMemberId: "member-2" }));
    }),
  );

  it.effect("leaves a fact that states nobody's standing with no subject", () =>
    Effect.gen(function* () {
      const { layer, rescope } = yield* makeStubs({
        row: {
          kind: "knowledge",
          text: "The workspace calls its sync engine Zero.",
          aboutMemberId: null,
        },
      });

      yield* PromoteMemoryLive({ memoryId: "memory-1", scope: "workspace" }).pipe(
        Effect.provide(layer),
      );

      expect(rescope).toHaveBeenCalledWith(expect.objectContaining({ aboutMemberId: null }));
    }),
  );

  it.effect("refuses a Circle that isn't theirs and a workspace it may not write", () =>
    Effect.gen(function* () {
      const { layer, rescope } = yield* makeStubs({ allowed: [CIRCLE_SCOPE] });

      const otherCircle = yield* PromoteMemoryLive({
        memoryId: "memory-1",
        scope: "circle",
        circleId: "circle-9",
      }).pipe(Effect.flip, Effect.provide(layer));
      const workspace = yield* PromoteMemoryLive({
        memoryId: "memory-1",
        scope: "workspace",
      }).pipe(Effect.flip, Effect.provide(layer));
      const noCircle = yield* PromoteMemoryLive({ memoryId: "memory-1", scope: "circle" }).pipe(
        Effect.flip,
        Effect.provide(layer),
      );
      const noId = yield* PromoteMemoryLive({ memoryId: "none", scope: "workspace" }).pipe(
        Effect.flip,
        Effect.provide(layer),
      );

      expect(otherCircle.guidance).toBe(PROMOTE_GUIDANCE.circleNotTheirs);
      expect(workspace.guidance).toBe(PROMOTE_GUIDANCE.workspaceDenied);
      expect(noCircle.guidance).toBe(PROMOTE_GUIDANCE.withoutCircle);
      expect(noId.guidance).toBe(PROMOTE_GUIDANCE.withoutId);
      expect(rescope).not.toHaveBeenCalled();
    }),
  );

  it.effect("refuses a public circle a circle turn can only read", () =>
    Effect.gen(function* () {
      const { layer, rescope } = yield* makeStubs();

      const refused = yield* PromoteMemoryLive({
        memoryId: "memory-1",
        scope: "circle",
        circleId: "circle-public",
      }).pipe(
        Effect.flip,
        Effect.provideService(
          ToolAudience,
          Audience.Circle({
            allowedCircleIds: ["circle-1"],
            circleId: "circle-1",
            sourcePostId: "post-1",
            sourceReplyId: Option.none(),
            publicMemoryScopes: [
              { kind: "circle", organizationId: USER.orgId, teamId: "circle-public" },
            ],
          }),
        ),
        Effect.provide(layer),
      );

      expect(refused.guidance).toBe(PROMOTE_GUIDANCE.circleNotTheirs);
      expect(rescope).not.toHaveBeenCalled();
    }),
  );

  it.effect("refuses a fact that is not their own member-scope fact", () =>
    Effect.gen(function* () {
      const { layer, rescope } = yield* makeStubs({ row: null });

      const failure = yield* PromoteMemoryLive({
        memoryId: "memory-1",
        scope: "workspace",
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(failure.guidance).toBe(PROMOTE_GUIDANCE.notOwn);
      expect(rescope).not.toHaveBeenCalled();
    }),
  );

  it.effect("keeps a personal fact where it is", () =>
    Effect.gen(function* () {
      const { layer, rescope } = yield* makeStubs({
        row: { kind: "personal", text: "Bruno is allergic to hazelnuts.", aboutMemberId: null },
      });

      const failure = yield* PromoteMemoryLive({
        memoryId: "memory-1",
        scope: "workspace",
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(failure.guidance).toBe(PROMOTE_GUIDANCE.personalKind);
      expect(rescope).not.toHaveBeenCalled();
    }),
  );

  it.effect("points at the fact the target scope already holds", () =>
    Effect.gen(function* () {
      const { capture, layer, scheduleMemorySync, scheduleProfileRefresh } = yield* makeStubs({
        rescope: vi.fn(() =>
          Effect.fail(
            new MemoryAlreadyInScopeError({
              existingMemoryId: "memory-7",
              memoryId: "memory-1",
              scopeKey: `workspace:${USER.orgId}`,
              message: "already there",
            }),
          ),
        ),
      });

      const failure = yield* PromoteMemoryLive({
        memoryId: "memory-1",
        scope: "workspace",
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(failure.guidance).toContain(PROMOTE_GUIDANCE.alreadyThere);
      expect(failure.guidance).toContain("memory-7");
      expect(scheduleMemorySync).not.toHaveBeenCalled();
      expect(scheduleProfileRefresh).not.toHaveBeenCalled();
      expect(capture).not.toHaveBeenCalled();
    }),
  );

  it.effect("turns a store refusal into guidance rather than an internal failure", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeStubs({
        rescope: vi.fn(() =>
          Effect.fail(new MemoryNotFoundError({ memoryId: "memory-1", message: "gone" })),
        ),
      });

      const failure = yield* PromoteMemoryLive({
        memoryId: "memory-1",
        scope: "workspace",
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(failure.guidance).toBe(PROMOTE_GUIDANCE.notOwn);
    }),
  );
});

describe("PromoteMemory in a shared agent chat", () => {
  it.effect("moves nothing to a scope that people outside the chat read", () =>
    Effect.gen(function* () {
      const { layer, rescope } = yield* makeStubs();

      const failure = yield* PromoteMemoryLive({ memoryId: "memory-1", scope: "workspace" }).pipe(
        Effect.flip,
        Effect.provideService(
          ChatReaders,
          Option.some({
            conversationId: "conversation-1",
            organizationId: USER.orgId,
            memberIds: [USER.memberId, "member-2"],
            circleIds: ["circle-1"],
          }),
        ),
        Effect.provide(layer),
      );

      expect(failure.guidance).toBe(MEMORY_POLICY_GUIDANCE.widerThanSharedChat);
      expect(rescope).not.toHaveBeenCalled();
    }),
  );
});
