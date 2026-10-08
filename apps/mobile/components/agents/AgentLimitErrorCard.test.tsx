/// <reference types="jest" />

import type { AgentErrorData } from "@reintersect/background-jobs/ai";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { AgentLimitErrorCard } from "./AgentLimitErrorCard";

const mockMutate = jest.fn();
const mockToast = jest.fn();
const mockAccounts: { current: unknown[] } = { current: [] };

jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [mockAccounts.current, { type: "complete" }],
  useZero: () => ({ mutate: (mutation: unknown) => mockMutate(mutation) }),
}));
jest.mock("@reintersect/zero", () => ({
  mutators: { ai: { resumeWhenAvailable: (args: unknown) => ({ resume: args }) } },
  queries: { ai: { modelProviders: () => ({ name: "modelProviders" }) } },
}));
jest.mock("@/lib/agents/agentSessionReset", () => ({
  resetAgentSession: jest.fn(),
  useAgentSessionConversation: () => "conversation-a",
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@/lib/toast", () => ({ showToast: (...args: unknown[]) => mockToast(...args) }));
jest.mock("@/lib/calendarTime", () => ({ CLOCK_HOUR_OPTIONS: {} }));
jest.mock("@/components/agents/AgentMessageParts", () => ({ AgentSpinner: () => null }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));

const limited = (): AgentErrorData => ({
  kind: "provider-usage-limit",
  phase: "failed",
  provider: "AnthropicClaudeCode",
  title: "Claude usage limit reached",
  resetsAt: Math.floor(Date.now() / 1000) + 3600,
  failedStreamId: "stream-1",
  retryable: false,
});

const renderCard = () =>
  render(
    <AgentLimitErrorCard
      data={limited()}
      conversationId="conversation-a"
      messageId="message-a"
      onRetry={() => Promise.resolve()}
    />,
  );

beforeEach(() => {
  mockMutate.mockReset();
  mockToast.mockReset();
  mockAccounts.current = [];
});

it("schedules the resume for the failed reply", async () => {
  mockMutate.mockReturnValue({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "success" }),
  });
  const screen = renderCard();

  fireEvent.press(screen.getByTestId("agentResumeWhenAvailable"));

  await waitFor(() =>
    expect(mockMutate).toHaveBeenCalledWith({
      resume: { conversationId: "conversation-a", assistantMessageId: "message-a" },
    }),
  );
  expect(mockToast).not.toHaveBeenCalled();
});

it("says so when the resume could not be scheduled", async () => {
  mockMutate.mockReturnValue({
    client: Promise.resolve({ type: "error", error: { message: "nope" } }),
    server: Promise.resolve({ type: "success" }),
  });
  const screen = renderCard();

  fireEvent.press(screen.getByTestId("agentResumeWhenAvailable"));

  await waitFor(() =>
    expect(mockToast).toHaveBeenCalledWith({
      title: "Couldn't schedule the resume. Try again.",
      kind: "error",
    }),
  );
});

it("brings Try again back when another account for the provider is ready", () => {
  mockAccounts.current = [{ provider: "AnthropicClaudeCode", refreshFailedAt: null }];
  const screen = renderCard();

  expect(screen.getByText("Try again")).toBeTruthy();
  expect(screen.queryByTestId("agentResumeWhenAvailable")).toBeNull();
});
