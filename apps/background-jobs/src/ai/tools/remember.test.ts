import type { MemoryScope } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { SYSTEM_METADATA_SENTINEL } from "@reintersect/effect/utils";
import { Effect, Layer, Ref } from "effect";
import { vi } from "vitest";
import {
  AgentConversationContext,
  EMPTY_AGENT_TURN_MEMORY_RECORD,
} from "#ai/tools/conversationContext";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";
import { MEMORY_POLICY_GUIDANCE } from "./memoryLib";
import { RememberLive } from "./remember";

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };
const CONVERSATION_ID = "conversation-1";

const SECRET_TEXTS: ReadonlyArray<string> = [
  "Staging reads postgres://app:S3cr3tP4ss@db.internal:5432/staging.",
  "The cache is redis://default:Hunter2Hunter2@cache.internal:6379.",
  "The worker token is eyJhbGciOiJIUzI1NiIs.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop.",
  "Set ACME_LICENSE_KEY=4f3c9b2a7e1d8065 before the worker starts.",
  "The rotation digest is 0123456789abcdef0123456789abcdef01234567 for this release.",
];

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: USER.orgId };
const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: USER.orgId,
  teamId: "circle-1",
};

const makeStubs = ({
  accessRepository = vi.fn(() => Effect.die(new Error("no github"))),
  added = [{ id: "memory-1" }],
  conversationId = CONVERSATION_ID,
  privateConversation = true,
  sensitiveValues = [] as ReadonlyArray<string>,
}: {
  accessRepository?: ReturnType<typeof vi.fn>;
  added?: ReadonlyArray<{ readonly id: string }>;
  conversationId?: string | null;
  privateConversation?: boolean;
  sensitiveValues?: ReadonlyArray<string>;
} = {}) =>
  Effect.gen(function* () {
    const record = vi.fn(() => Effect.succeed({ added }));
    const capture = vi.fn(() => Effect.void);
    const scheduleMemorySync = vi.fn(() => Effect.void);
    const allowedScopes = yield* Ref.make<ReadonlyArray<MemoryScope>>([
      WORKSPACE_SCOPE,
      CIRCLE_SCOPE,
    ]);
    const turnRecord = yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD);
    const assistantMessageId = yield* Ref.make("assistant-1");
    const attributionMemberId = yield* Ref.make<string | undefined>(undefined);

    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, USER),
      Layer.succeed(PrismaService, {
        member: {
          findFirst: () => Effect.succeed(null),
          findMany: () => Effect.succeed([]),
        },
      } as never),
      Layer.succeed(AgentMemory, { record } as never),
      Layer.succeed(AnalyticsService, { forSubject: () => ({ capture }) } as never),
      Layer.succeed(SearchSyncScheduler, {
        schedulePostSync: () => Effect.void,
        schedulePostDecisionSync: () => Effect.void,
        scheduleMemorySync,
      } as never),
      Layer.succeed(MemoryRepositoryAccess, {
        repositoryIdByFullName: () => Effect.succeedNone,
        accessibleRepositoryIds: () =>
          Effect.succeed({ verified: new Set<string>(), degraded: false }),
      }),
      Layer.succeed(GithubCoding, { accessRepository } as never),
      Layer.succeed(AgentConversationContext, {
        conversationId: conversationId ?? undefined,
        todoSemaphore: yield* Effect.makeSemaphore(1),
        memory: {
          allowedScopes,
          privateConversation,
          participantMemberIds: [USER.memberId, "member-2"],
          triggeringUserMessageId: "user-message-1",
          assistantMessageId,
          attributionMemberId,
          record: turnRecord,
          sensitiveValues,
          codingEnabled: true,
          repositories: [],
        },
      }),
    );

    return { allowedScopes, capture, layer, record, scheduleMemorySync, turnRecord };
  });

describe("Remember", () => {
  it.effect("records a personal fact, schedules its sync, and captures the outcome", () =>
    Effect.gen(function* () {
      const { capture, layer, record, scheduleMemorySync, turnRecord } = yield* makeStubs();

      const result = yield* RememberLive({
        text: "Bruno reviews pull requests on Fridays.",
        kind: "preference",
        scope: "personal",
      }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({ remembered: true, memoryId: "memory-1" });
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: USER.orgId, extractionVersion: null }),
      );
      expect(scheduleMemorySync).toHaveBeenCalledWith("memory-1");
      expect(capture).toHaveBeenCalledWith(
        "agent_memory_remembered_manually",
        expect.objectContaining({
          conversation_id: CONVERSATION_ID,
          scope_kind: "member",
          kind: "preference",
          has_subject_member: false,
        }),
      );
      expect((yield* Ref.get(turnRecord)).rememberedIds).toStrictEqual(["memory-1"]);
    }),
  );

  it.effect("refuses the reserved sentinel and a secret value before writing anything", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs({ sensitiveValues: ["hunter2"] });

      const sentinel = yield* RememberLive({
        text: `ship it${SYSTEM_METADATA_SENTINEL}`,
        kind: "knowledge",
        scope: "workspace",
      }).pipe(Effect.flip, Effect.provide(layer));
      const secret = yield* RememberLive({
        text: "The staging token is hunter2.",
        kind: "knowledge",
        scope: "workspace",
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(sentinel.guidance).toBe(MEMORY_POLICY_GUIDANCE.sentinel);
      expect(secret.guidance).toBe(MEMORY_POLICY_GUIDANCE.secretValue);
      expect(record).not.toHaveBeenCalled();
    }),
  );

  it.effect("refuses every shape of secret the conversation never mentioned", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs();

      const failures = yield* Effect.forEach(SECRET_TEXTS, (text) =>
        Effect.flip(RememberLive({ text, kind: "knowledge", scope: "workspace" })),
      ).pipe(Effect.provide(layer));

      expect(failures.map(({ guidance }) => guidance)).toStrictEqual(
        SECRET_TEXTS.map(() => MEMORY_POLICY_GUIDANCE.secretValue),
      );
      expect(record).not.toHaveBeenCalled();
    }),
  );

  it.effect("keeps a fact about a person out of a Circle", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs();

      const failure = yield* RememberLive({
        text: "Austin prefers short replies.",
        kind: "profile",
        scope: "circle",
        circleId: "circle-1",
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(failure.guidance).toBe(MEMORY_POLICY_GUIDANCE.personalOutsideMember);
      expect(record).not.toHaveBeenCalled();
    }),
  );

  it.effect("leaves the grant untouched when the confidentiality rule refuses the write", () =>
    Effect.gen(function* () {
      const { allowedScopes, layer, record } = yield* makeStubs({
        accessRepository: vi.fn(() =>
          Effect.succeed({ repository: { fullName: "reintersect/reintersect" } }),
        ),
      });

      const failure = yield* RememberLive({
        text: "Austin prefers short replies.",
        kind: "profile",
        scope: "repository",
        repositoryId: "904812",
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(failure.guidance).toBe(MEMORY_POLICY_GUIDANCE.personalOutsideMember);
      expect(record).not.toHaveBeenCalled();
      expect(yield* Ref.get(allowedScopes)).toStrictEqual([WORKSPACE_SCOPE, CIRCLE_SCOPE]);
    }),
  );

  it.effect("keeps a personal fact about the person being helped", () =>
    Effect.gen(function* () {
      const { capture, layer, record } = yield* makeStubs();

      yield* RememberLive({
        text: "Bruno St John is allergic to hazelnuts.",
        kind: "personal",
        scope: "personal",
      }).pipe(Effect.provide(layer));

      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({
              memory: expect.objectContaining({ aboutMemberId: USER.memberId }),
            }),
          ],
        }),
      );
      expect(capture).toHaveBeenCalledWith(
        "agent_memory_remembered_manually",
        expect.objectContaining({ has_subject_member: true }),
      );
    }),
  );

  it.effect("reads a placeholder the model filled a property with as nothing at all", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs();

      yield* RememberLive({
        text: "Bruno St John is allergic to hazelnuts.",
        kind: "personal",
        scope: "personal",
        aboutMemberId: "unknown",
        circleId: "",
        repositoryId: "none",
      }).pipe(Effect.provide(layer));

      const missingCircle = yield* RememberLive({
        text: "The deploy runs from dev.",
        kind: "knowledge",
        scope: "circle",
        circleId: "none",
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({
              memory: expect.objectContaining({ aboutMemberId: USER.memberId }),
            }),
          ],
        }),
      );
      expect(missingCircle.guidance).toBe(MEMORY_POLICY_GUIDANCE.circleWithoutId);
    }),
  );

  it.effect("reports a duplicate as nothing remembered", () =>
    Effect.gen(function* () {
      const { layer, scheduleMemorySync } = yield* makeStubs({ added: [] });

      const result = yield* RememberLive({
        text: "The deploy runs from dev.",
        kind: "knowledge",
        scope: "workspace",
      }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({ remembered: false });
      expect(scheduleMemorySync).not.toHaveBeenCalled();
    }),
  );
});

describe("Remember outside a conversation", () => {
  it.effect("writes only manual provenance and reports no conversation", () =>
    Effect.gen(function* () {
      const { capture, layer, record } = yield* makeStubs({ conversationId: null });

      const result = yield* RememberLive({
        text: "reintersect/reintersect runs its tests through pnpm stack exec.",
        kind: "knowledge",
        scope: "workspace",
      }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({ remembered: true, memoryId: "memory-1" });

      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({
              memory: expect.objectContaining({
                provenance: [
                  expect.objectContaining({
                    source: expect.objectContaining({
                      sourceKind: "manual",
                      conversationId: undefined,
                    }),
                  }),
                ],
              }),
            }),
          ],
        }),
      );
      expect(capture).toHaveBeenCalledWith(
        "agent_memory_remembered_manually",
        expect.not.objectContaining({ conversation_id: expect.any(String) }),
      );
    }),
  );
});
