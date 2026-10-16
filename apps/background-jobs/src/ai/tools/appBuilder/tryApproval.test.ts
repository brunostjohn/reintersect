import type { TryAppPreviewTool } from "./tryApproval";
import type { TryAppPreviewInput } from "./trySchemas";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, RedisClientService } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { beforeEach, vi } from "vitest";
import { TRY_APP_PREVIEW_NEEDS_APPROVAL } from "./constants";
import { describeTryApproval, withTryApproval } from "./tryApproval";

const gate = vi.hoisted(() => ({
  gated: [] as Array<{ readonly conversationId: string; readonly toolName: string }>,
  ran: [] as Array<unknown>,
}));

interface ConditionalTool {
  readonly execute: (input: TryAppPreviewInput, options: unknown) => Promise<unknown>;
  readonly when: (input: TryAppPreviewInput) => boolean;
}

vi.mock("#ai/approvals/index", async () => {
  const effect = await import("effect");

  return {
    requireToolApproval: ({ tool, when }: { readonly tool: object; readonly when: unknown }) => ({
      ...tool,
      when,
    }),
    makeToolApprovalGate: (turn: { readonly conversationId: string }) =>
      effect.Effect.succeed({
        apply: (tools: Record<string, ConditionalTool>) =>
          effect.Record.map(tools, (tool, toolName) => ({
            ...tool,
            execute: (input: TryAppPreviewInput, options: unknown) => {
              if (!tool.when(input)) return tool.execute(input, options);

              gate.gated.push({ conversationId: turn.conversationId, toolName });

              return Promise.resolve({ status: "approval-requested" });
            },
          })),
      }),
  };
});

vi.mock("./versions", async () => {
  const effect = await import("effect");

  return {
    loadOwnedVersion: () => effect.Effect.succeedSome({ number: 3, app: { name: "Standup" } }),
  };
});

const TURN = {
  user: { memberId: "member-1", userId: "user-1", orgId: "org-1" },
  conversationId: "builder-chat",
  agentKind: "reintersect" as const,
  codingSandbox: true,
  mode: "attended" as const,
};

const TOOL = {
  description: "Try a preview",
  inputSchema: {},
  execute: (input: TryAppPreviewInput) => {
    gate.ran.push(input);

    return Promise.resolve({ status: "answered" });
  },
} as unknown as TryAppPreviewTool;

const OPTIONS = { toolCallId: "call-1", messages: [] } as never;

const ServiceStubs = Layer.mergeAll(
  Layer.succeed(AnalyticsService, {} as never),
  Layer.succeed(PrismaService, {} as never),
  Layer.succeed(RedisClientService, {} as never),
);

const tryInput = (changesConnectedTools: boolean): TryAppPreviewInput => ({
  appId: "app-1",
  versionId: "version-3",
  run: { kind: "command", command: "standup", options: { team: "web", lead: true } },
  changesConnectedTools,
});

beforeEach(() => {
  gate.gated = [];
  gate.ran = [];
});

describe("TryAppPreview approval", () => {
  it.effect("runs read-only tries straight away", () =>
    Effect.gen(function* () {
      const tool = yield* withTryApproval({ tool: TOOL, turn: TURN });

      const output = yield* Effect.promise(() =>
        Promise.resolve(tool.execute?.(tryInput(false), OPTIONS)),
      );

      expect(output).toEqual({ status: "answered" });
      expect(gate.ran).toEqual([tryInput(false)]);
      expect(gate.gated).toEqual([]);
    }).pipe(Effect.provide(ServiceStubs)),
  );

  it.effect("waits for the member's approval when a try may change connected tools", () =>
    Effect.gen(function* () {
      const tool = yield* withTryApproval({ tool: TOOL, turn: TURN });

      const output = yield* Effect.promise(() =>
        Promise.resolve(tool.execute?.(tryInput(true), OPTIONS)),
      );

      expect(output).toEqual({ status: "approval-requested" });
      expect(gate.gated).toEqual([{ conversationId: "builder-chat", toolName: "TryAppPreview" }]);
      expect(gate.ran).toEqual([]);
    }).pipe(Effect.provide(ServiceStubs)),
  );

  it.effect("refuses a changing try in an unattended run and still runs read-only ones", () =>
    Effect.gen(function* () {
      const tool = yield* withTryApproval({ tool: TOOL, turn: { ...TURN, mode: "unattended" } });

      const refused = yield* Effect.promise(() =>
        Promise.resolve(tool.execute?.(tryInput(true), OPTIONS)),
      );
      const readOnly = yield* Effect.promise(() =>
        Promise.resolve(tool.execute?.(tryInput(false), OPTIONS)),
      );

      expect(refused).toEqual({
        status: "failed",
        reason: "needs-approval",
        run: { kind: "command", name: "standup" },
        message: TRY_APP_PREVIEW_NEEDS_APPROVAL,
        findings: [],
      });
      expect(TRY_APP_PREVIEW_NEEDS_APPROVAL).toBe(
        "This preview run may change things in a connected tool, so it needs the member's approval, which isn't available in this run.",
      );
      expect(readOnly).toEqual({ status: "answered" });
      expect(gate.gated).toEqual([]);
    }).pipe(Effect.provide(ServiceStubs)),
  );

  it.effect("names the app, version, run and options in the approval, without secrets", () =>
    Effect.gen(function* () {
      const summary = yield* describeTryApproval(TURN.user)(tryInput(true));

      expect(summary).toMatchObject({
        appName: "Standup",
        appId: "app-1",
        toolTitle: "/standup",
        destructive: false,
        arguments: [
          { label: "team", value: "web" },
          { label: "lead", value: "true" },
        ],
      });
      expect(summary.summary).toContain("/standup");
      expect(summary.summary).toContain("Standup");
      expect(summary.summary).toContain("3");
    }).pipe(Effect.provide(ServiceStubs)),
  );
});
