import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { UIMessageChunk, UIMessageStreamWriter } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import type { OpenHarnessTurnError } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import {
  AIHarnessAgentCreateSessionErrorCause,
  AIProviderOverloadedCause,
  AiGenerationError,
  HarnessCredentialsMissingError,
  HarnessCredentialsStaleError,
  HarnessDisabledError,
  HarnessSandboxUnavailableError,
  HarnessSessionRestoreError,
} from "@reintersect/effect/errors";
import {
  HarnessCredentialBrokerError,
  VercelSandboxNotFoundError,
} from "@reintersect/effect/services";
import { Effect, Logger, Option } from "effect";
import { CodingPublishFailedError, CodingRepositoryNotFoundError } from "#ai/tools/coding/errors";
import {
  endFailedHarnessTurn,
  HarnessNothingToSendError,
  sandboxWentAway,
} from "./harnessTurnFailure";

const PROVIDER = ModelProvider.AnthropicClaudeCode;

const createSessionFailure = (message: string) =>
  new AiGenerationError({
    cause: new AIHarnessAgentCreateSessionErrorCause({
      message: "Failed to create session",
      originalError: Option.some(new Error(message)),
    }),
  });

const endWith = (
  error: OpenHarnessTurnError | HarnessNothingToSendError,
  agent: HarnessKind = "claudeCode",
) =>
  Effect.gen(function* () {
    const chunks: Array<UIMessageChunk> = [];
    const writer = {
      write: (chunk: UIMessageChunk) => chunks.push(chunk),
    } as unknown as UIMessageStreamWriter<AgentUIMessage>;

    const end = yield* Effect.fail(error).pipe(
      endFailedHarnessTurn({
        writer,
        agent,
        provider: PROVIDER,
        conversationId: "conversation-1",
        streamId: "stream-1",
      }),
    );

    return { end, chunks };
  });

describe("endFailedHarnessTurn", () => {
  it.effect("asks the member to reconnect when the subscription is missing or stale", () =>
    Effect.gen(function* () {
      const missing = yield* endWith(
        new HarnessCredentialsMissingError({ provider: PROVIDER, message: "No subscription." }),
      );
      const stale = yield* endWith(
        new HarnessCredentialsStaleError({ provider: PROVIDER, message: "Refresh failed." }),
      );

      expect(missing.chunks).toStrictEqual([
        {
          type: "data-agentError",
          id: "agent-error",
          data: expect.objectContaining({
            kind: "provider-credentials",
            phase: "failed",
            provider: PROVIDER,
            retryable: false,
          }),
        },
      ]);
      expect(missing.end).toMatchObject({
        _tag: "failed",
        attempt: 1,
        providerCause: { _tag: "Some", value: { _tag: "AIProviderCredentialsRejectedCause" } },
      });
      expect(stale.chunks[0]).toMatchObject({
        data: { kind: "provider-credentials", detail: expect.stringContaining("revoked") },
      });
    }),
  );

  it.effect("names the agent and why its session couldn't start", () =>
    Effect.gen(function* () {
      const sandbox = yield* endWith(
        new HarnessSandboxUnavailableError({
          message: "The agent's sandbox could not be started.",
        }),
      );
      const disabled = yield* endWith(
        new HarnessDisabledError({ message: "This agent is not available for this member yet." }),
        "codex",
      );
      const broker = yield* endWith(new HarnessCredentialBrokerError({ message: "token leak" }));
      const gone = yield* endWith(
        new VercelSandboxNotFoundError({ message: "Missing.", operation: "command.run" }),
      );

      expect(sandbox.chunks).toStrictEqual([
        {
          type: "data-agentError",
          id: "agent-error",
          data: {
            kind: "session-start",
            phase: "failed",
            provider: PROVIDER,
            title: "Claude Code couldn't start its session",
            detail: "Its workspace didn't come up. Try again in a moment.",
            retryable: true,
          },
        },
      ]);
      expect(disabled.chunks[0]).toMatchObject({
        data: {
          kind: "session-start",
          title: "Codex couldn't start its session",
          detail: "Codex isn't turned on for you yet.",
          retryable: false,
        },
      });
      expect(broker.chunks[0]).toMatchObject({
        data: {
          kind: "session-start",
          detail: "Reintersect couldn't hand it your Anthropic sign-in. Try again in a moment.",
        },
      });
      expect(gone.chunks[0]).toMatchObject({
        data: { kind: "session-start", detail: expect.stringContaining("workspace") },
      });
      expect(broker.chunks[0]).not.toMatchObject({
        data: { detail: expect.stringContaining("token leak") },
      });
    }),
  );

  it.effect("says there was nothing to send without the internal message", () =>
    Effect.gen(function* () {
      const { chunks } = yield* endWith(new HarnessNothingToSendError({ message: "Nothing new." }));

      expect(chunks[0]).toMatchObject({
        data: {
          kind: "internal",
          provider: null,
          title: "Claude Code couldn't finish this reply",
          detail: "There was no new message to send to Claude Code.",
        },
      });
    }),
  );

  it.effect("ends a failed publish with its own card naming the file or the reason", () =>
    Effect.gen(function* () {
      const secret = yield* endWith(
        new CodingPublishFailedError({
          reason: "commit_failed",
          repository: "acme/widget",
          file: ".env.local",
          message: "Nothing was committed.",
        }),
      );
      const moved = yield* endWith(
        new CodingPublishFailedError({
          reason: "moved",
          repository: "acme/widget",
          message: "The branch moved.",
        }),
        "codex",
      );
      const running = yield* endWith(
        new CodingPublishFailedError({ reason: "commands_running", message: "Still running." }),
      );

      expect(secret.chunks).toStrictEqual([
        {
          type: "data-agentError",
          id: "agent-error",
          data: {
            kind: "publish-failed",
            phase: "failed",
            provider: PROVIDER,
            title: "Claude Code couldn't publish its work",
            detail:
              ".env.local looks like it holds a secret, so nothing in acme/widget was published. Remove it or add it to .gitignore, then try again.",
            retryable: false,
          },
        },
      ]);
      expect(secret.end).toStrictEqual({
        _tag: "failed",
        attempt: 1,
        providerCause: Option.none(),
      });
      expect(moved.chunks[0]).toMatchObject({
        data: {
          title: "Codex couldn't publish its work",
          detail: "The branch in acme/widget moved on GitHub, so the push was refused.",
        },
      });
      expect(running.chunks[0]).toMatchObject({
        data: {
          detail: "Commands were still running when the reply ended, so nothing was published.",
        },
      });
    }),
  );

  it.effect("offers a fresh session when the earlier session could not be restored", () =>
    Effect.gen(function* () {
      const claude = yield* endWith(
        new HarnessSessionRestoreError({ provider: PROVIDER, message: "The backup was lost." }),
      );
      const codex = yield* endWith(
        new HarnessSessionRestoreError({
          provider: ModelProvider.OpenAICodex,
          message: "The backup could not be downloaded.",
        }),
        "codex",
      );

      expect(claude.chunks).toStrictEqual([
        {
          type: "data-agentError",
          id: "agent-error",
          data: {
            kind: "session-unrecoverable",
            phase: "failed",
            provider: PROVIDER,
            title: "Claude Code couldn't restore its session",
            detail:
              "Claude Code's workspace was replaced and its earlier session couldn't be restored. A fresh session keeps this conversation, but Claude Code starts without its earlier working memory.",
            retryable: false,
          },
        },
      ]);
      expect(claude.end).toStrictEqual({
        _tag: "failed",
        attempt: 1,
        providerCause: Option.none(),
      });
      expect(codex.chunks[0]).toMatchObject({
        data: {
          kind: "session-unrecoverable",
          provider: ModelProvider.OpenAICodex,
          title: "Codex couldn't restore its session",
        },
      });
      expect(codex.chunks[0]).not.toMatchObject({
        data: { detail: expect.stringContaining("downloaded") },
      });
    }),
  );

  it.effect("keeps infrastructure failures generic but names the agent", () =>
    Effect.gen(function* () {
      const { chunks, end } = yield* endWith(
        new CodingRepositoryNotFoundError({ repositoryId: "repo-1", message: "Gone." }),
      );

      expect(chunks[0]).toMatchObject({
        data: {
          kind: "internal",
          provider: null,
          title: "Claude Code couldn't finish this reply",
        },
      });
      expect(chunks[0]).not.toMatchObject({ data: { detail: expect.anything() } });
      expect(end).toStrictEqual({ _tag: "failed", attempt: 1, providerCause: Option.none() });
    }),
  );

  it.effect("classifies a bridge start failure from the harness text", () =>
    Effect.gen(function* () {
      const limited = yield* endWith(createSessionFailure("API Error: 429 rate_limit_error"));
      const opaque = yield* endWith(createSessionFailure("bridge exited before it was ready"));
      const overloaded = yield* endWith(
        new AiGenerationError({
          cause: new AIProviderOverloadedCause({
            provider: PROVIDER,
            status: Option.some(529),
            retryAfterMillis: Option.none(),
            originalError: Option.none(),
            message: "Overloaded",
          }),
        }),
      );

      expect(limited.chunks[0]).toMatchObject({ data: { kind: "provider-rate-limit" } });
      expect(opaque.chunks[0]).toMatchObject({
        data: {
          kind: "session-start",
          detail: "Its session closed before it could reply. Try again.",
        },
      });
      expect(overloaded.chunks[0]).toMatchObject({ data: { kind: "provider-overloaded" } });
    }),
  );
});

describe("endFailedHarnessTurn logging", () => {
  it.effect("logs the turn ids and the redacted startup failure", () => {
    const logged: Array<unknown> = [];
    const collect = Logger.make(({ message }) => {
      logged.push(message);
    });

    return Effect.gen(function* () {
      yield* endWith(
        createSessionFailure(
          "claude-code bridge exited before becoming ready.\n\nstderr:\n[harness:claude-code:error] listen EADDRINUSE: address already in use 0.0.0.0:3198 token=ghp_abcdefghijklmnopqrstuvwxyz0123456789",
        ),
      );

      expect(logged).toContainEqual([
        "The agent turn ended before it streamed",
        {
          conversationId: "conversation-1",
          streamId: "stream-1",
          failure: "AiGenerationError:AIHarnessAgentCreateSessionErrorCause",
          errorTag: "AIHarnessAgentCreateSessionErrorCause",
          errorMessage: "Failed to create session",
          errorDetail: [
            "claude-code bridge exited before becoming ready.",
            "stderr:",
            "[harness:claude-code:error] listen EADDRINUSE: address already in use 0.0.0.0:3198 token=[Redacted]",
          ],
        },
      ]);
    }).pipe(Effect.provide(Logger.replace(Logger.defaultLogger, collect)));
  });
});

describe("sandboxWentAway", () => {
  it("recognises the failures that mean the sandbox no longer exists", () => {
    expect(sandboxWentAway(new HarnessSandboxUnavailableError({ message: "Gone." }))).toBe(true);
    expect(
      sandboxWentAway(
        new VercelSandboxNotFoundError({ message: "Missing.", operation: "command.run" }),
      ),
    ).toBe(true);
    expect(sandboxWentAway(new HarnessDisabledError({ message: "Off." }))).toBe(false);
    expect(sandboxWentAway(new Error("plain"))).toBe(false);
  });
});
