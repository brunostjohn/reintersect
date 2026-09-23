import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { panelTabServerMutators } from "#mutations/server/panelTab";

const ctx = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

type SandboxState = "Running" | "Stopped";

const seedTerminalTab = Effect.fn("test.seedTerminalTab")(function* (
  sandboxState: SandboxState | undefined,
) {
  const db = yield* PrismaService;
  const conversationId = createId();
  const tabId = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Coding",
    },
  });
  yield* db.memberAgentConversationPanelTab.create({
    data: {
      id: tabId,
      memberId: BRUNO_MEMBER_ID,
      conversationId,
      kind: "terminal",
      title: "Terminal",
      position: "a0",
    },
  });

  if (sandboxState !== undefined) {
    yield* db.memberAgentConversationCodingSandbox.create({
      data: {
        conversationId,
        vercelSandboxName: `sandbox-${conversationId}`,
        state: sandboxState,
        lastTurnAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
  }

  return { conversationId, tabId };
});

const killJobsFor = (tabId: string) =>
  Effect.gen(function* () {
    const backgroundJobs = yield* BackgroundJobsTest;
    const jobs = yield* backgroundJobs.getScheduledJobs;

    return jobs.filter(
      (job) =>
        job.jobId === "kill-coding-terminal-session" &&
        job.idempotencyKey === `kill-terminal-${tabId}`,
    );
  });

describe("[zero.server] panelTab.remove", () => {
  it.effect(
    "deletes the tab and kills its terminal session when the sandbox is running",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { conversationId, tabId } = yield* seedTerminalTab("Running");

        yield* runMutator(panelTabServerMutators.remove, { args: { id: tabId }, ctx });

        expect(yield* db.memberAgentConversationPanelTab.count({ where: { id: tabId } })).toBe(0);
        expect(yield* killJobsFor(tabId)).toStrictEqual([
          expect.objectContaining({ payload: { conversationId, tabId } }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "schedules nothing when the sandbox is stopped or missing",
    Effect.fn(
      function* () {
        const stopped = yield* seedTerminalTab("Stopped");
        const missing = yield* seedTerminalTab(undefined);

        yield* runMutator(panelTabServerMutators.remove, { args: { id: stopped.tabId }, ctx });
        yield* runMutator(panelTabServerMutators.remove, { args: { id: missing.tabId }, ctx });

        expect(yield* killJobsFor(stopped.tabId)).toStrictEqual([]);
        expect(yield* killJobsFor(missing.tabId)).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "ignores another member's tab",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { tabId } = yield* seedTerminalTab("Running");

        yield* runMutator(panelTabServerMutators.remove, {
          args: { id: tabId },
          ctx: { ...ctx, memberId: AUSTIN_MEMBER_ID },
        });

        expect(yield* db.memberAgentConversationPanelTab.count({ where: { id: tabId } })).toBe(1);
        expect(yield* killJobsFor(tabId)).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
