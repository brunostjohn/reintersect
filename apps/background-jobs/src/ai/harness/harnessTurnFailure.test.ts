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
import { Effect, Option } from "effect";
import { CodingRepositoryNotFoundError } from "#ai/tools/coding/errors";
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

const endWith = (error: OpenHarnessTurnError | HarnessNothingToSendError) =>
  Effect.gen(function* () {
    const chunks: Array<UIMessageChunk> = [];
    const writer = {
      write: (chunk: UIMessageChunk) => chunks.push(chunk),
    } as unknown as UIMessageStreamWriter<AgentUIMessage>;

    const end = yield* Effect.fail(error).pipe(
      endFailedHarnessTurn({ writer, provider: PROVIDER, conversationId: "conversation-1" }),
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

  it.effect("shows the internal card with the reason for sandbox and rollout failures", () =>
    Effect.gen(function* () {
      const failures = [
        new HarnessSandboxUnavailableError({
          message: "The agent's sandbox could not be started.",
        }),
        new HarnessDisabledError({ message: "This agent is not available for this member yet." }),
        new HarnessNothingToSendError({ message: "Nothing new." }),
      ];

      const cards = yield* Effect.forEach(failures, (failure) =>
        endWith(failure).pipe(Effect.map(({ chunks }) => chunks[0])),
      );

      expect(cards).toStrictEqual(
        failures.map((failure) => ({
          type: "data-agentError",
          id: "agent-error",
          data: expect.objectContaining({
            kind: "internal",
            provider: null,
            detail: failure.message,
          }),
        })),
      );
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
      );

      expect(claude.chunks).toStrictEqual([
        {
          type: "data-agentError",
          id: "agent-error",
          data: {
            kind: "session-unrecoverable",
            phase: "failed",
            provider: PROVIDER,
            title: "Couldn't restore Claude Code's session",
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
          title: "Couldn't restore Codex's session",
        },
      });
      expect(codex.chunks[0]).not.toMatchObject({
        data: { detail: expect.stringContaining("downloaded") },
      });
    }),
  );

  it.effect("keeps broker and infrastructure failures generic", () =>
    Effect.gen(function* () {
      const broker = yield* endWith(new HarnessCredentialBrokerError({ message: "token leak" }));
      const infrastructure = yield* endWith(
        new CodingRepositoryNotFoundError({ repositoryId: "repo-1", message: "Gone." }),
      );

      for (const { chunks, end } of [broker, infrastructure]) {
        expect(chunks[0]).toMatchObject({ data: { kind: "internal", provider: null } });
        expect(chunks[0]).not.toMatchObject({ data: { detail: expect.anything() } });
        expect(end).toStrictEqual({ _tag: "failed", attempt: 1, providerCause: Option.none() });
      }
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
      expect(opaque.chunks[0]).toMatchObject({ data: { kind: "internal" } });
      expect(overloaded.chunks[0]).toMatchObject({ data: { kind: "provider-overloaded" } });
    }),
  );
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
