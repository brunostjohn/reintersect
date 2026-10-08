/// <reference types="jest" />

import type { AgentErrorData } from "@reintersect/background-jobs/ai";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Exit } from "effect";
import { AgentSessionContext } from "@/lib/agents/agentSessionReset";
import { AgentErrorCard } from "./AgentErrorCard";

const mockReset = jest.fn();
const mockToast = jest.fn();
const mockPush = jest.fn();

jest.mock("@/lib/agents/agentSessionReset", () => {
  const { createContext, useContext } = jest.requireActual<typeof import("react")>("react");
  const MockSessionContext = createContext<string | undefined>(undefined);
  return {
    AgentSessionContext: MockSessionContext,
    resetAgentSession: (id: string) => mockReset(id),
    useAgentSessionConversation: () => useContext(MockSessionContext),
  };
});
jest.mock("expo-router", () => ({ useRouter: () => ({ push: (path: string) => mockPush(path) }) }));
jest.mock("@/lib/calendarTime", () => ({ CLOCK_HOUR_OPTIONS: {} }));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@/lib/toast", () => ({ showToast: (...args: unknown[]) => mockToast(...args) }));
jest.mock("@/components/agents/AgentMessageParts", () => ({ AgentSpinner: () => null }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));

const unrecoverable: AgentErrorData = {
  kind: "session-unrecoverable",
  phase: "failed",
  provider: "AnthropicClaudeCode",
  title: "Couldn't restore Claude Code's session",
  retryable: false,
};

const renderCard = (onRetry: () => Promise<void>) =>
  render(
    <AgentSessionContext.Provider value="conversation-a">
      <AgentErrorCard data={unrecoverable} onRetry={onRetry} />
    </AgentSessionContext.Provider>,
  );

beforeEach(() => {
  mockReset.mockReset();
  mockToast.mockReset();
  mockPush.mockReset();
});

it("starts a fresh session, then continues the reply", async () => {
  const onRetry = jest.fn(() => Promise.resolve());
  mockReset.mockResolvedValue(Exit.void);
  const screen = renderCard(onRetry);

  expect(screen.queryByText("Try again")).toBeNull();
  fireEvent.press(screen.getByTestId("agentStartFreshSession"));

  await waitFor(() => expect(onRetry).toHaveBeenCalledTimes(1));
  expect(mockReset).toHaveBeenCalledWith("conversation-a");
});

it("keeps the reply as it is when the reset fails", async () => {
  const onRetry = jest.fn(() => Promise.resolve());
  mockReset.mockResolvedValue(Exit.fail("unavailable"));
  const screen = renderCard(onRetry);

  fireEvent.press(screen.getByTestId("agentStartFreshSession"));

  await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
  expect(onRetry).not.toHaveBeenCalled();
});

it("shows an account switch as a quiet note, not a recovery", () => {
  const screen = render(
    <AgentErrorCard
      data={{
        kind: "account-switched",
        phase: "recovered",
        provider: "AnthropicClaudeCode",
        title: "Continued on bruno@example.com",
        retryable: false,
      }}
    />,
  );

  expect(screen.getByTestId("agentNote")).toBeTruthy();
  expect(screen.getByText("Continued on bruno@example.com")).toBeTruthy();
  expect(screen.queryByTestId("agentErrorCard")).toBeNull();
});

it("says when a scheduled resume picks the reply back up, without a retry", () => {
  const screen = render(
    <AgentErrorCard
      data={{
        kind: "provider-usage-limit",
        phase: "failed",
        provider: "AnthropicClaudeCode",
        title: "Claude usage limit reached",
        resetsAt: Math.floor(Date.now() / 1000) + 3600,
        nextAttemptAt: Date.now() + 3_600_000,
        retryable: false,
      }}
      onRetry={() => Promise.resolve()}
      onResumeWhenAvailable={() => Promise.resolve()}
    />,
  );

  expect(screen.getByText(/^Picks back up /)).toBeTruthy();
  expect(screen.queryByText("Try again")).toBeNull();
  expect(screen.queryByTestId("agentResumeWhenAvailable")).toBeNull();
  expect(screen.getByTestId("agentErrorCard").props.accessibilityRole).toBe("summary");
});

it("offers resume later and another account on a limit with no account ready", async () => {
  const onResume = jest.fn(() => Promise.resolve());
  const screen = render(
    <AgentErrorCard
      data={{
        kind: "provider-usage-limit",
        phase: "failed",
        provider: "AnthropicClaudeCode",
        title: "Claude usage limit reached",
        resetsAt: Math.floor(Date.now() / 1000) + 3600,
        failedStreamId: "stream-1",
        retryable: false,
      }}
      onRetry={() => Promise.resolve()}
      onResumeWhenAvailable={onResume}
    />,
  );

  expect(screen.queryByText("Try again")).toBeNull();
  fireEvent.press(screen.getByTestId("agentResumeWhenAvailable"));
  await waitFor(() => expect(onResume).toHaveBeenCalledTimes(1));
  fireEvent.press(screen.getByTestId("agentAddAccount"));
  expect(mockPush).toHaveBeenCalledWith("/settings/agents/providers");
});

it("keeps Try again on a stopped reply stream", async () => {
  const onRetry = jest.fn(() => Promise.resolve());
  const screen = render(
    <AgentErrorCard
      data={{
        kind: "stream-failed",
        phase: "failed",
        provider: null,
        title: "Claude Code's reply stream stopped",
        retryable: true,
      }}
      onRetry={onRetry}
    />,
  );

  fireEvent.press(screen.getByText("Try again"));
  await waitFor(() => expect(onRetry).toHaveBeenCalledTimes(1));
});
