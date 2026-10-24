import type { MutatorResultDetails } from "@reintersect/database/zero";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useExecutePost } from "./useExecutePost.svelte";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  executePost: vi.fn((args: unknown) => args),
  createId: vi.fn(),
  createUlid: vi.fn((ms: number) => `ulid-${ms}`),
  standardErrorHandler: vi.fn(),
  capture: vi.fn(),
  openAgentRunsFor: vi.fn(),
}));

vi.mock("@paralleldrive/cuid2", () => ({ createId: mocks.createId }));
vi.mock("@reintersect/database/ulid", () => ({ createUlid: mocks.createUlid }));
vi.mock("@reintersect/zero", () => ({ mutators: { ai: { executePost: mocks.executePost } } }));
vi.mock("$lib/components/zero", () => ({ useZero: () => ({ mutate: mocks.mutate }) }));
vi.mock("$lib/components/teams/postView/agentRuns", () => ({
  openAgentRunsFor: mocks.openAgentRunsFor,
}));
vi.mock("$lib/utils", () => ({ standardErrorHandler: mocks.standardErrorHandler }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$lib/analytics/session", () => ({
  currentAnalyticsSessionId: () => "posthog-session-1",
}));
vi.mock("$lib/preferences", () => ({
  useAgentNoun: () => ({ lower: "agent", title: "Agent" }),
}));

const model = {
  modelId: "gpt-5.5",
  provider: "OpenAICodex" as const,
  reasoningEffort: "medium" as const,
};
const note = { type: "doc", content: [] };

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
  mocks.createId
    .mockReturnValueOnce("conversation-id")
    .mockReturnValueOnce("participant-id")
    .mockReturnValueOnce("share-id")
    .mockReturnValueOnce("system-event-id")
    .mockReturnValueOnce("assistant-id")
    .mockReturnValueOnce("stream-id");
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("useExecutePost", () => {
  it("mints every id client-side and starts the run with the chosen model", async () => {
    const server = Promise.withResolvers<MutatorResultDetails>();
    mocks.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: server.promise,
    });

    const execute = useExecutePost();
    const result = await execute({
      postId: "post-id",
      teamId: "team-id",
      agent: "reintersect",
      model,
      note,
      source: "actions_bar",
      skippedDialog: false,
    });

    expect(result).toBe(true);
    expect(mocks.executePost).toHaveBeenCalledWith({
      postId: "post-id",
      conversationId: "conversation-id",
      participantId: "participant-id",
      shareId: "share-id",
      systemEventId: "system-event-id",
      eventId: "ulid-1700000000000",
      assistantMessageId: "assistant-id",
      assistantEventId: "ulid-1700000000001",
      streamId: "stream-id",
      startedAt: 1_700_000_000_000,
      conversationType: "reintersect",
      modelProvider: "OpenAICodex",
      modelId: "gpt-5.5",
      reasoningEffort: "medium",
      posthogSessionId: "posthog-session-1",
      note,
    });
    expect(mocks.capture).toHaveBeenCalledWith("post_execute_submitted", {
      post_id: "post-id",
      target_circle_id: "team-id",
      conversation_id: "conversation-id",
      model_id: "gpt-5.5",
      model_provider: "OpenAICodex",
      agent_kind: "reintersect",
      skipped_dialog: false,
      source: "actions_bar",
    });
    expect(mocks.openAgentRunsFor).toHaveBeenCalledWith("post-id");
  });

  it("starts the run on the chosen agent and reports that agent", async () => {
    mocks.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    });

    await useExecutePost()({
      postId: "post-id",
      teamId: "team-id",
      agent: "codex",
      model,
      source: "dropdown",
      skippedDialog: true,
    });

    expect(mocks.executePost).toHaveBeenCalledWith(
      expect.objectContaining({ conversationType: "codex", modelProvider: "OpenAICodex" }),
    );
    expect(mocks.capture).toHaveBeenCalledWith(
      "post_execute_submitted",
      expect.objectContaining({ agent_kind: "codex", skipped_dialog: true, source: "dropdown" }),
    );
  });

  it("omits the note key entirely when nothing was written", async () => {
    mocks.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    });

    await useExecutePost()({
      postId: "post-id",
      teamId: "team-id",
      agent: "reintersect",
      model,
      source: "dropdown",
      skippedDialog: true,
    });

    expect(mocks.executePost.mock.calls[0]?.[0]).not.toHaveProperty("note");
  });

  it("reports an optimistic rejection and returns false", async () => {
    const error = { type: "zero" as const, message: "No access" };
    mocks.mutate.mockReturnValue({
      client: Promise.resolve({ type: "error", error }),
      server: Promise.resolve({ type: "error", error }),
    });

    const result = await useExecutePost()({
      postId: "post-id",
      teamId: "team-id",
      agent: "codex",
      model,
      source: "actions_bar",
      skippedDialog: false,
    });

    expect(result).toBe(false);
    expect(mocks.standardErrorHandler).toHaveBeenCalledWith("Couldn't start the agent", error);
    expect(mocks.openAgentRunsFor).not.toHaveBeenCalled();
  });

  it("reports a rejection in the caller's own words when the caller names the failure", async () => {
    const error = { type: "zero" as const, message: "No access" };
    mocks.mutate.mockReturnValue({
      client: Promise.resolve({ type: "error", error }),
      server: Promise.resolve({ type: "error", error }),
    });

    const result = await useExecutePost()({
      postId: "post-id",
      teamId: "team-id",
      agent: "reintersect",
      model,
      note,
      source: "proactive_triage",
      skippedDialog: false,
      failureMessage: "Couldn't start the run. Try again.",
    });

    expect(result).toBe(false);
    expect(mocks.standardErrorHandler).toHaveBeenCalledWith(
      "Couldn't start the run. Try again.",
      error,
    );
    expect(mocks.capture).not.toHaveBeenCalled();
  });
});
