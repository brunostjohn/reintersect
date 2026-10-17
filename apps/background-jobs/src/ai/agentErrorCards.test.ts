import { ModelProvider } from "@reintersect/database";
import { describe, expect, it } from "vitest";
import {
  accountSwitchNote,
  draftPublishedNote,
  internalAgentError,
  publishFailedAgentError,
  sessionStartAgentError,
  streamFailedAgentError,
} from "./agentErrorCards";

const CLAUDE = ModelProvider.AnthropicClaudeCode;

const CODEX = ModelProvider.OpenAICodex;

const PUBLISHED = {
  repository: "acme/widget",
  number: 42,
  url: "https://github.com/acme/widget/pull/42",
  committed: true,
} as const;

describe("agent cards", () => {
  it("names the agent that couldn't start and why", () => {
    expect(sessionStartAgentError({ agent: "codex", provider: CODEX, reason: "sign-in" })).toEqual({
      kind: "session-start",
      phase: "failed",
      provider: CODEX,
      title: "Codex couldn't start its session",
      detail: "Reintersect couldn't hand it your OpenAI sign-in. Try again in a moment.",
      retryable: true,
    });
  });

  it("names the agent whose reply stream stopped, for the native agent too", () => {
    expect(streamFailedAgentError("codex")).toMatchObject({
      kind: "stream-failed",
      phase: "failed",
      provider: null,
      title: "Codex's reply stream stopped",
      retryable: true,
    });
    expect(streamFailedAgentError("reintersect").title).toBe("Reintersect's reply stream stopped");
  });

  it("leaves the detail off an internal failure without a known reason", () => {
    const data = internalAgentError({ agent: "claudeCode" });

    expect(data.title).toBe("Claude Code couldn't finish this reply");
    expect(Object.keys(data)).not.toContain("detail");
    expect(internalAgentError({ agent: "reintersect", reason: "interrupted" }).detail).toBe(
      "Something went wrong before it finished. Try again to pick up where it stopped.",
    );
  });

  it("names the repository when a publish fails, or falls back to a plain noun", () => {
    const named = publishFailedAgentError({
      agent: "claudeCode",
      provider: CLAUDE,
      failure: { reason: "protected", repository: "acme/widget" },
    });
    const unnamed = publishFailedAgentError({
      agent: "claudeCode",
      provider: CLAUDE,
      failure: { reason: "unpublished" },
    });

    expect(named).toMatchObject({
      kind: "publish-failed",
      title: "Claude Code couldn't publish its work",
      detail: "The branch in acme/widget is protected, so the push was refused.",
      retryable: false,
    });
    expect(unnamed.detail).toBe(
      "Changes in the repository weren't committed to a draft PR before the reply ended.",
    );
  });
});

describe("agent notes", () => {
  it("says a draft PR was opened or updated with the unpublished work", () => {
    expect(
      draftPublishedNote({ provider: CLAUDE, published: { ...PUBLISHED, status: "created" } }),
    ).toEqual({
      kind: "draft-published",
      phase: "recovered",
      provider: CLAUDE,
      title: "Opened draft PR #42 in acme/widget with the unpublished work",
      retryable: false,
    });
    expect(
      draftPublishedNote({ provider: CLAUDE, published: { ...PUBLISHED, status: "updated" } })
        .title,
    ).toBe("Updated draft PR #42 in acme/widget with the unpublished work");
  });

  it("names the branch an empty repository's first push created instead of a pull request", () => {
    expect(
      draftPublishedNote({
        provider: CLAUDE,
        published: {
          repository: "acme/widget",
          branch: "main",
          url: "https://github.com/acme/widget",
          status: "initialCommit",
          committed: true,
        },
      }).title,
    ).toBe("Pushed the unpublished work to main as the first commit in acme/widget");
  });

  it("records an account switch as its own quiet kind", () => {
    expect(accountSwitchNote({ provider: CLAUDE, account: "b@example.com" })).toEqual({
      kind: "account-switched",
      phase: "recovered",
      provider: CLAUDE,
      title: "Continued on b@example.com",
      retryable: false,
    });
  });
});
