import type { BuildHarnessOptions } from "#ai/harness/types";
import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Option, Redacted } from "effect";
import { vi } from "vitest";

const captured = vi.hoisted(() => ({ settings: [] as Array<Record<string, unknown>> }));

vi.mock("@ai-sdk/harness-claude-code", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ai-sdk/harness-claude-code")>();

  return {
    ...actual,
    createClaudeCode: (settings: Parameters<typeof actual.createClaudeCode>[0]) => {
      captured.settings.push({ ...settings });

      return actual.createClaudeCode(settings);
    },
  };
});

vi.mock("@ai-sdk/harness-codex", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ai-sdk/harness-codex")>();

  return {
    ...actual,
    createCodex: (settings: Parameters<typeof actual.createCodex>[0]) => {
      captured.settings.push({ ...settings });

      return actual.createCodex(settings);
    },
  };
});

const { HarnessAdapters, HarnessAdaptersLive } = await import("#ai/harness/adapters");
const { harnessBootstraps } = await import("#ai/harness/bootstrap");

const TOKEN = "member-subscription-token";

const baseOptions = {
  accessToken: Redacted.make(TOKEN),
  accountId: Option.none(),
  port: 4100,
  reasoningEffort: "high",
  startupTimeout: Duration.seconds(90),
} satisfies Omit<BuildHarnessOptions, "kind">;

const build = (options: BuildHarnessOptions) =>
  Effect.gen(function* () {
    const adapters = yield* HarnessAdapters;

    const built = yield* adapters.build(options);
    const bootstrap = yield* Effect.promise(() => Promise.resolve(built.harness.getBootstrap?.()));

    return { ...built, bootstrap, settings: captured.settings.at(-1) };
  }).pipe(Effect.provide(HarnessAdaptersLive));

const withoutAuth = (settings: Record<string, unknown> | undefined) =>
  JSON.stringify({ ...settings, auth: undefined });

describe("HarnessAdaptersLive", () => {
  it.effect("builds Claude Code with the member's OAuth token and our pinned bootstrap", () =>
    Effect.gen(function* () {
      const built = yield* build({
        ...baseOptions,
        kind: "claudeCode",
        accountId: Option.some("acct-ignored"),
      });

      expect(built.settings).toEqual({
        auth: { CLAUDE_CODE_OAUTH_TOKEN: TOKEN },
        port: 4100,
        effort: "high",
        forwardSubagentText: true,
        startupTimeoutMs: 90_000,
        env: {
          BRIDGE_CHANNEL_TOKEN: "",
          CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: "1",
          CLAUDE_CODE_BG_TASKS_REPORT_RUNNING: "1",
          HARNESS_BACKGROUND_WAIT_CEILING_MS: "1800000",
        },
      });
      expect(built.harness.harnessId).toBe("claude-code");
      expect(built.headers).toEqual({});
      expect(built.bootstrap).toBe(harnessBootstraps.claudeCode);
      expect(withoutAuth(built.settings)).not.toContain(TOKEN);
    }),
  );

  it.effect("builds Codex against the ChatGPT backend with the account header", () =>
    Effect.gen(function* () {
      const built = yield* build({
        ...baseOptions,
        kind: "codex",
        accountId: Option.some("acct-1"),
      });

      expect(built.settings).toEqual({
        auth: { CODEX_API_KEY: TOKEN, OPENAI_BASE_URL: "https://chatgpt.com/backend-api/codex" },
        port: 4100,
        reasoningEffort: "high",
        startupTimeoutMs: 90_000,
        codexConfig: {
          shell_environment_policy: {
            inherit: "all",
            ignore_default_excludes: true,
            exclude: ["BRIDGE_CHANNEL_TOKEN", "CODEX_API_KEY", "AI_GATEWAY_API_KEY"],
          },
        },
      });
      expect(built.harness.harnessId).toBe("codex");
      expect(built.headers).toEqual({ "ChatGPT-Account-ID": "acct-1" });
      expect(built.bootstrap).toBe(harnessBootstraps.codex);
      expect(withoutAuth(built.settings)).not.toContain(TOKEN);
      expect(JSON.stringify(built.headers)).not.toContain(TOKEN);
    }),
  );

  it.effect("omits the account header when Codex has no account id", () =>
    Effect.gen(function* () {
      const built = yield* build({ ...baseOptions, kind: "codex" });

      expect(built.headers).toEqual({});
    }),
  );
});
