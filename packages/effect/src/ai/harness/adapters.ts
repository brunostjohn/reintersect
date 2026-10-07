import type { BuildHarnessOptions, HarnessAdaptersService } from "./types";
import { createClaudeCode } from "@ai-sdk/harness-claude-code";
import { createCodex } from "@ai-sdk/harness-codex";
import { Context, Duration, Effect, Layer, Match, Option, Redacted } from "effect";
import { CODEX_BASE_URL } from "#ai/adapters/codex/constants";
import { harnessBootstraps } from "./bootstrap";

const CHATGPT_ACCOUNT_ID_HEADER = "ChatGPT-Account-ID";
const BRIDGE_TOKEN_VARIABLE = "BRIDGE_CHANNEL_TOKEN";
const BACKGROUND_WAIT_LIMIT = Duration.minutes(30);

const CLAUDE_CODE_ENVIRONMENT = {
  [BRIDGE_TOKEN_VARIABLE]: "",
  CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: "1",
  CLAUDE_CODE_BG_TASKS_REPORT_RUNNING: "1",
  HARNESS_BACKGROUND_WAIT_CEILING_MS: String(Duration.toMillis(BACKGROUND_WAIT_LIMIT)),
};

const CODEX_SHELL_ENVIRONMENT_POLICY = {
  inherit: "all",
  ignore_default_excludes: true,
  exclude: [BRIDGE_TOKEN_VARIABLE, "CODEX_API_KEY", "AI_GATEWAY_API_KEY"],
};

export class HarnessAdapters extends Context.Tag("@reintersect/effect/ai/harness/HarnessAdapters")<
  HarnessAdapters,
  HarnessAdaptersService
>() {}

export const HarnessAdaptersLive = Layer.succeed(HarnessAdapters, {
  build: Effect.fn("HarnessAdapters.build")(function* (options: BuildHarnessOptions) {
    const accessToken = Redacted.value(options.accessToken);
    const startupTimeoutMs = Duration.toMillis(options.startupTimeout);

    const { adapter, headers } = Match.value(options.kind).pipe(
      Match.when("claudeCode", () => ({
        adapter: createClaudeCode({
          auth: { CLAUDE_CODE_OAUTH_TOKEN: accessToken },
          port: options.port,
          effort: options.reasoningEffort,
          forwardSubagentText: true,
          startupTimeoutMs,
          env: CLAUDE_CODE_ENVIRONMENT,
        }),
        headers: {},
      })),
      Match.when("codex", () => ({
        adapter: createCodex({
          auth: { CODEX_API_KEY: accessToken, OPENAI_BASE_URL: CODEX_BASE_URL },
          port: options.port,
          reasoningEffort: options.reasoningEffort,
          startupTimeoutMs,
          codexConfig: { shell_environment_policy: CODEX_SHELL_ENVIRONMENT_POLICY },
        }),
        headers: Option.match(options.accountId, {
          onNone: () => ({}),
          onSome: (accountId) => ({ [CHATGPT_ACCOUNT_ID_HEADER]: accountId }),
        }),
      })),
      Match.exhaustive,
    );
    const bootstrap = harnessBootstraps[options.kind];

    return {
      harness: { ...adapter, getBootstrap: () => Promise.resolve(bootstrap) },
      headers,
    };
  }),
});
