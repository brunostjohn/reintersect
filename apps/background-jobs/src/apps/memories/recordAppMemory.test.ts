import type { MemoryRecordOperation } from "@reintersect/agent-memory";
import type { RecordAppMemoryRequest } from "./recordAppMemory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { recordAppMemory } from "./recordAppMemory";

const fakes = vi.hoisted(() => ({ memoryEnabled: vi.fn() }));

vi.mock("#memory/flag", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#memory/flag")>()),
  memoryEnabled: fakes.memoryEnabled,
}));

const ORG_ID = "org-1";
const REQUESTED_AT = new Date("2026-10-05T09:00:00.000Z");

const WORKSPACE_INSTALL = {
  id: "install-1",
  appId: "app-1",
  organizationId: ORG_ID,
  kind: "Workspace",
  memberId: null,
  status: "Active",
  app: { archivedAt: null },
  member: null,
  installedByMember: { id: "member-admin", userId: "user-admin" },
};

const DEV_INSTALL = {
  ...WORKSPACE_INSTALL,
  id: "install-dev",
  kind: "DevMember",
  memberId: "member-dev",
  member: { id: "member-dev", userId: "user-dev" },
};

const REQUEST: RecordAppMemoryRequest = {
  installId: "install-1",
  nonce: "nonce-1",
  text: "The billing migration ships on Thursday.",
  requestedAt: REQUESTED_AT,
};

interface HarnessOptions {
  readonly install?: unknown;
  readonly circle?: { readonly id: string } | null;
  readonly member?: { readonly id: string } | null;
  readonly added?: boolean;
}

const makeLayer = ({
  install = WORKSPACE_INSTALL,
  circle = { id: "team-1" },
  member = { id: "member-subject" },
  added = true,
}: HarnessOptions) => {
  const harness = {
    operations: [] as MemoryRecordOperation[],
    profiles: [] as string[],
    syncBatches: [] as ReadonlyArray<string>[],
    synced: [] as string[],
  };
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      appInstall: { findUnique: vi.fn(() => Effect.succeed(install)) },
      team: { findFirst: vi.fn(() => Effect.succeed(circle)) },
      member: { findFirst: vi.fn(() => Effect.succeed(member)) },
    } as never),
    Layer.succeed(AgentMemory, {
      record: ({ operations }: { readonly operations: ReadonlyArray<MemoryRecordOperation> }) =>
        Effect.sync(() => {
          harness.operations.push(...operations);

          return {
            added: added ? [{ id: "memory-new" }] : [],
            blockedByForget: 0,
            droppedSecret: 0,
            skippedDuplicate: added ? 0 : 1,
            superseded: [],
            supersedeRaced: 0,
            touchedScopes: added ? [{ kind: "workspace", organizationId: ORG_ID }] : [],
          };
        }),
    } as never),
    Layer.succeed(MemoryScheduling, {
      ...memorySchedulingNoop,
      scheduleProfileRefresh: ({ scopeKey }) => Effect.sync(() => harness.profiles.push(scopeKey)),
    }),
    Layer.succeed(SearchSyncScheduler, {
      scheduleAgentConversationMessagesSync: () => Effect.void,
      scheduleLinkSync: () => Effect.void,
      scheduleCallTranscriptSync: () => Effect.void,
      scheduleAssetSync: () => Effect.void,
      schedulePostSync: () => Effect.void,
      schedulePostDecisionSync: () => Effect.void,
      scheduleMemorySync: (memoryId) => Effect.sync(() => harness.synced.push(memoryId)),
      scheduleMemoriesSync: (memoryIds) => Effect.sync(() => harness.syncBatches.push(memoryIds)),
    }),
    AnalyticsTestLayer,
  );

  return { harness, layer };
};

const memoryOf = (operations: ReadonlyArray<MemoryRecordOperation>) => {
  const [operation] = operations;

  if (operation?.operation !== "add") throw new Error("Expected one add operation");

  return operation.memory;
};

describe("recordAppMemory", () => {
  it.effect("writes a workspace fact with the app's provenance", () => {
    const { harness, layer } = makeLayer({});

    fakes.memoryEnabled.mockReturnValue(Effect.succeed(true));

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const result = yield* recordAppMemory({
        ...REQUEST,
        aboutMemberId: "member-subject",
        source: { url: "https://tracker.example.com/tickets/42", title: "Ticket 42" },
      });
      const memory = memoryOf(harness.operations);

      expect(result).toEqual({ status: "succeeded", added: 1 });
      expect(memory).toMatchObject({
        scope: { kind: "workspace", organizationId: ORG_ID },
        kind: "knowledge",
        salience: "useful",
        aboutMemberId: "member-subject",
        text: "The billing migration ships on Thursday.",
        recordedAt: REQUESTED_AT,
      });
      expect(memory.provenance).toEqual([
        {
          source: {
            sourceKind: "app",
            appInstallId: "install-1",
            nonce: "nonce-1",
            externalUrl: "https://tracker.example.com/tickets/42",
            externalTitle: "Ticket 42",
          },
          authorMemberId: null,
          observedAt: REQUESTED_AT,
          quote: null,
        },
      ]);
      expect(harness.syncBatches).toEqual([["memory-new"]]);
      expect(harness.synced).toEqual([]);
      expect(harness.profiles).toEqual([`workspace:${ORG_ID}`]);
      expect(fakes.memoryEnabled).toHaveBeenCalledWith({
        organizationId: ORG_ID,
        userId: "user-admin",
      });

      const [captured] = yield* posthog.getCapturedEvents;

      expect(captured).toMatchObject({
        event: "app_memory_written",
        distinctId: "user-admin",
        properties: expect.objectContaining({
          app_id: "app-1",
          install_id: "install-1",
          install_kind: "workspace",
          scope_kind: "workspace",
          has_subject_member: true,
          has_source: true,
        }),
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("scopes a fact to the circle the app named", () => {
    const { harness, layer } = makeLayer({});

    fakes.memoryEnabled.mockReturnValue(Effect.succeed(true));

    return Effect.gen(function* () {
      yield* recordAppMemory({ ...REQUEST, circleId: "team-1" });

      expect(memoryOf(harness.operations).scope).toEqual({
        kind: "circle",
        organizationId: ORG_ID,
        teamId: "team-1",
      });
      expect(memoryOf(harness.operations).aboutMemberId).toBeNull();
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps a dev install's facts in the developer's own memory", () => {
    const { harness, layer } = makeLayer({ install: DEV_INSTALL });

    fakes.memoryEnabled.mockReturnValue(Effect.succeed(true));

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* recordAppMemory({ ...REQUEST, installId: "install-dev", circleId: "team-1" });

      expect(memoryOf(harness.operations).scope).toEqual({
        kind: "member",
        organizationId: ORG_ID,
        memberId: "member-dev",
      });
      expect((yield* posthog.getCapturedEvents)[0]?.properties).toMatchObject({
        install_kind: "dev",
        scope_kind: "member",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips an install that is no longer active", () => {
    const { harness, layer } = makeLayer({
      install: { ...WORKSPACE_INSTALL, status: "Revoked" },
    });

    fakes.memoryEnabled.mockReturnValue(Effect.succeed(true));

    return Effect.gen(function* () {
      expect(yield* recordAppMemory(REQUEST)).toEqual({
        status: "skipped",
        reason: "install_inactive",
      });
      expect(harness.operations).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips the write when memory is off for the workspace", () => {
    const { harness, layer } = makeLayer({});

    fakes.memoryEnabled.mockReturnValue(Effect.succeed(false));

    return Effect.gen(function* () {
      expect(yield* recordAppMemory(REQUEST)).toEqual({
        status: "skipped",
        reason: "feature_disabled",
      });
      expect(harness.operations).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips a fact whose circle is gone", () => {
    const { harness, layer } = makeLayer({ circle: null });

    fakes.memoryEnabled.mockReturnValue(Effect.succeed(true));

    return Effect.gen(function* () {
      expect(yield* recordAppMemory({ ...REQUEST, circleId: "team-gone" })).toEqual({
        status: "skipped",
        reason: "target_removed",
      });
      expect(harness.operations).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("captures nothing when the fact was already known", () => {
    const { layer } = makeLayer({ added: false });

    fakes.memoryEnabled.mockReturnValue(Effect.succeed(true));

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      expect(yield* recordAppMemory(REQUEST)).toEqual({ status: "succeeded", added: 0 });
      expect(yield* posthog.getCaptureAttempts).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps the write when analytics fails", () => {
    const { harness, layer } = makeLayer({});

    fakes.memoryEnabled.mockReturnValue(Effect.succeed(true));

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;

      expect(yield* recordAppMemory(REQUEST)).toEqual({ status: "succeeded", added: 1 });
      expect(harness.syncBatches).toEqual([["memory-new"]]);
    }).pipe(Effect.provide(layer));
  });
});
