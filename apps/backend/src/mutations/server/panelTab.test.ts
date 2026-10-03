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
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Exit } from "effect";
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

const seedCommand = Effect.fn("test.seedCommand")(function* (personalEnvironmentIncluded: boolean) {
  const db = yield* PrismaService;
  const conversationId = createId();
  const sandboxId = createId();
  const commandId = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Coding",
    },
  });
  yield* db.memberAgentConversationCodingSandbox.create({
    data: {
      id: sandboxId,
      conversationId,
      vercelSandboxName: `sandbox-${conversationId}`,
      state: "Running",
      lastTurnAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
  yield* db.memberAgentConversationCodingCommand.create({
    data: {
      id: commandId,
      sandboxId,
      personalEnvironmentIncluded,
      interactive: true,
      vercelSessionId: `session-${commandId}`,
      vercelCommandId: `command-${commandId}`,
      command: "python3",
      cwd: "/reintersect/sandbox",
      mode: "Background",
      state: "Running",
    },
  });

  return { conversationId, commandId };
});

interface AddCommandTabOptions {
  readonly conversationId: string;
  readonly commandId: string;
  readonly memberId?: string;
}

const addCommandTab = (options: AddCommandTabOptions) =>
  runMutator(panelTabServerMutators.add, {
    args: {
      id: createId(),
      conversationId: options.conversationId,
      kind: "commandTerminal",
      targetId: options.commandId,
      title: "python3",
      position: "a0",
    },
    ctx: { ...ctx, memberId: options.memberId ?? BRUNO_MEMBER_ID },
  }).pipe(Effect.exit);

const commandUnavailable = Exit.fail(
  new NotAllowedException({ message: "That command isn't available in this conversation." }),
);

describe("[zero.server] panelTab.add", () => {
  it.effect(
    "opens a tab attached to a command in the same conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { conversationId, commandId } = yield* seedCommand(false);

        expect(yield* addCommandTab({ conversationId, commandId })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(
          yield* db.memberAgentConversationPanelTab.findMany({
            where: { conversationId },
            select: { kind: true, targetId: true },
          }),
        ).toStrictEqual([{ kind: "commandTerminal", targetId: commandId }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a command from another conversation or one the caller cannot read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const mine = yield* seedCommand(false);
        const foreign = yield* seedCommand(false);
        const personal = yield* seedCommand(true);

        yield* db.sharedMemberToMemberAgentConversation.create({
          data: {
            id: createId(),
            conversationId: personal.conversationId,
            memberId: AUSTIN_MEMBER_ID,
            permission: "read",
            grantedById: BRUNO_MEMBER_ID,
          },
        });

        expect(
          yield* addCommandTab({
            conversationId: mine.conversationId,
            commandId: foreign.commandId,
          }),
        ).toStrictEqual(commandUnavailable);
        expect(yield* addCommandTab({ ...personal, memberId: AUSTIN_MEMBER_ID })).toStrictEqual(
          commandUnavailable,
        );
        expect(
          yield* db.memberAgentConversationPanelTab.count({
            where: { conversationId: { in: [mine.conversationId, personal.conversationId] } },
          }),
        ).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const seedPreview = Effect.fn("test.seedPreview")(function* () {
  const db = yield* PrismaService;
  const conversationId = createId();
  const sandboxId = createId();
  const previewId = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Coding",
    },
  });
  yield* db.memberAgentConversationCodingSandbox.create({
    data: {
      id: sandboxId,
      conversationId,
      vercelSandboxName: `sandbox-${conversationId}`,
      state: "Running",
      lastTurnAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
  yield* db.memberAgentConversationCodingPreview.create({
    data: {
      id: previewId,
      sandboxId,
      port: 5173,
      hostname: `5173-main-${previewId}.previews.reintersect.com`,
      state: "Active",
    },
  });

  return { conversationId, previewId };
});

interface BrowserTabOptions {
  readonly conversationId: string;
  readonly previewId: string;
  readonly memberId?: string;
}

const addBrowserTab = ({ conversationId, previewId, memberId }: BrowserTabOptions) =>
  runMutator(panelTabServerMutators.add, {
    args: {
      id: createId(),
      conversationId,
      kind: "browser",
      targetId: previewId,
      path: "/",
      title: "Storefront",
      position: "a0",
    },
    ctx: { ...ctx, memberId: memberId ?? BRUNO_MEMBER_ID },
  }).pipe(Effect.exit);

const previewUnavailable = Exit.fail(
  new NotAllowedException({ message: "That preview isn't available in this conversation." }),
);

describe("[zero.server] panelTab for a browser tab", () => {
  it.effect(
    "opens and navigates a tab for a preview in the same conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { conversationId, previewId } = yield* seedPreview();
        const blankId = createId();

        expect(yield* addBrowserTab({ conversationId, previewId })).toStrictEqual(
          Exit.succeed(undefined),
        );

        yield* runMutator(panelTabServerMutators.add, {
          args: {
            id: blankId,
            conversationId,
            kind: "browser",
            targetId: null,
            path: null,
            title: "Browser",
            position: "a1",
          },
          ctx,
        });
        yield* db.memberAgentConversationPanelTab.deleteMany({
          where: { conversationId, targetId: previewId },
        });
        yield* runMutator(panelTabServerMutators.navigate, {
          args: { id: blankId, targetId: previewId, path: "/checkout", title: "Storefront" },
          ctx,
        });

        expect(
          yield* db.memberAgentConversationPanelTab.findMany({
            where: { conversationId },
            select: { kind: true, targetId: true, path: true },
          }),
        ).toStrictEqual([{ kind: "browser", targetId: previewId, path: "/checkout" }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a preview from another conversation or one the caller cannot read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const mine = yield* seedPreview();
        const foreign = yield* seedPreview();
        const blankId = createId();

        yield* runMutator(panelTabServerMutators.add, {
          args: {
            id: blankId,
            conversationId: mine.conversationId,
            kind: "browser",
            targetId: null,
            path: null,
            title: "Browser",
            position: "a0",
          },
          ctx,
        });

        expect(
          yield* addBrowserTab({
            conversationId: mine.conversationId,
            previewId: foreign.previewId,
          }),
        ).toStrictEqual(previewUnavailable);
        expect(yield* addBrowserTab({ ...mine, memberId: AUSTIN_MEMBER_ID })).toStrictEqual(
          previewUnavailable,
        );
        expect(
          yield* runMutator(panelTabServerMutators.navigate, {
            args: { id: blankId, targetId: foreign.previewId, path: "/", title: "Storefront" },
            ctx,
          }).pipe(Effect.exit),
        ).toStrictEqual(previewUnavailable);
        expect(
          yield* runMutator(panelTabServerMutators.navigate, {
            args: { id: blankId, targetId: mine.previewId, path: "/", title: "Storefront" },
            ctx: { ...ctx, memberId: AUSTIN_MEMBER_ID },
          }).pipe(Effect.exit),
        ).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.memberAgentConversationPanelTab.findMany({
            where: { conversationId: mine.conversationId },
            select: { targetId: true },
          }),
        ).toStrictEqual([{ targetId: null }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const seedTask = Effect.fn("test.seedTask")(function* (kind: "Subagent" | "BackgroundCommand") {
  const db = yield* PrismaService;
  const conversationId = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Claude Code",
      conversationType: "claudeCode",
    },
  });

  const task = yield* db.memberAgentConversationTask.create({
    data: {
      conversationId,
      kind,
      description: "Audit the billing webhooks",
      startedAt: new Date(),
    },
  });

  return { conversationId, taskId: task.id };
});

interface AddSubagentTabOptions {
  readonly conversationId: string;
  readonly taskId: string;
  readonly memberId?: string;
}

const addSubagentTab = (options: AddSubagentTabOptions) =>
  runMutator(panelTabServerMutators.add, {
    args: {
      id: createId(),
      conversationId: options.conversationId,
      kind: "subagent",
      targetId: options.taskId,
      title: "Audit the billing webhooks",
      position: "a0",
    },
    ctx: { ...ctx, memberId: options.memberId ?? BRUNO_MEMBER_ID },
  }).pipe(Effect.exit);

const subagentUnavailable = Exit.fail(
  new NotAllowedException({ message: "That subagent isn't available in this conversation." }),
);

describe("[zero.server] panelTab.add for a subagent", () => {
  it.effect(
    "opens a tab for a subagent in the same conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { conversationId, taskId } = yield* seedTask("Subagent");

        expect(yield* addSubagentTab({ conversationId, taskId })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(
          yield* db.memberAgentConversationPanelTab.findMany({
            where: { conversationId },
            select: { kind: true, targetId: true },
          }),
        ).toStrictEqual([{ kind: "subagent", targetId: taskId }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a task from another conversation, a task that is not a subagent, or one the caller cannot read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const mine = yield* seedTask("Subagent");
        const foreign = yield* seedTask("Subagent");
        const command = yield* seedTask("BackgroundCommand");

        expect(
          yield* addSubagentTab({ conversationId: mine.conversationId, taskId: foreign.taskId }),
        ).toStrictEqual(subagentUnavailable);
        expect(yield* addSubagentTab(command)).toStrictEqual(subagentUnavailable);
        expect(yield* addSubagentTab({ ...mine, memberId: AUSTIN_MEMBER_ID })).toStrictEqual(
          subagentUnavailable,
        );
        expect(
          yield* db.memberAgentConversationPanelTab.count({
            where: {
              conversationId: { in: [mine.conversationId, command.conversationId] },
            },
          }),
        ).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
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
