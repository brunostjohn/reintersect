/// <reference types="jest" />

import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { McpConnectionRequestCard } from "./McpConnectionRequestCard";

const mockOpenAuth = jest.fn((_url: string, _redirect: string) =>
  Promise.resolve({ type: "cancel" }),
);
const mockStartConnection = jest.fn((_target: unknown) =>
  Promise.resolve({
    url: "https://api.reintersect.com/integrations/mcp/connect/start?token=token-1",
  }),
);
const mockConnectors: { current: readonly unknown[] } = { current: [] };

jest.mock("@/components/native/Icon", () => ({ Icon: () => null, useIconColor: () => "#000000" }));
jest.mock("@reintersect/ui-react-native", () => {
  const { Text: NativeText } = jest.requireActual("react-native");

  return { Text: NativeText, cn: (...classes: unknown[]) => classes.filter(Boolean).join(" ") };
});
jest.mock("expo-image", () => ({ Image: () => null }));
jest.mock("@/components/brand/ToolkitLogo", () => ({ ToolkitLogo: () => null }));
jest.mock("expo-web-browser", () => ({
  openAuthSessionAsync: (url: string, redirect: string) => mockOpenAuth(url, redirect),
}));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@/lib/toast", () => ({ showToast: jest.fn() }));
jest.mock("@/lib/haptics", () => ({ haptics: { tap: jest.fn() } }));
jest.mock("@/hooks/useAgentNoun", () => ({ useAgentNoun: () => ({ title: "Agent" }) }));
jest.mock("@/lib/effect/client", () => ({
  eq: { mutationOptions: (options: unknown) => options },
}));
jest.mock("@/lib/effect/rpc", () => ({ McpConnectorsRPCClient: {} }));
jest.mock("@tanstack/react-query", () => ({
  useMutation: () => ({ mutateAsync: (target: unknown) => mockStartConnection(target) }),
}));
jest.mock("@reintersect/zero", () => ({
  queries: { mcpConnectors: { workspace: () => "connectors" } },
}));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [mockConnectors.current, { type: "complete" }],
}));

const INPUT = { connectorId: "connector-1", purpose: "List your open issues." };

const renderCard = (onCancel = jest.fn(() => Promise.resolve())) =>
  render(
    <McpConnectionRequestCard
      input={INPUT}
      connectorId="connector-1"
      requiredScope={undefined}
      conversationId="conversation-1"
      toolCallId="call-1"
      onCancel={onCancel}
    />,
  );

beforeEach(() => {
  mockOpenAuth.mockClear();
  mockStartConnection.mockClear();
  mockConnectors.current = [{ id: "connector-1", slug: "linear", name: "Linear", app: null }];
});

it("starts the MCP connection from the app and hands the paused turn to the backend", async () => {
  const view = renderCard();

  expect(view.getByText("Reintersect Agent would like to use Linear.")).toBeTruthy();
  expect(view.getByText("To list your open issues.")).toBeTruthy();

  fireEvent.press(view.getByTestId("mcpConnectionConnect"));

  expect(mockStartConnection).toHaveBeenCalledWith({
    connectorId: "connector-1",
    requiredScope: undefined,
    turn: { conversationId: "conversation-1", toolCallId: "call-1" },
  });
  await waitFor(() =>
    expect(mockOpenAuth).toHaveBeenCalledWith(
      "https://api.reintersect.com/integrations/mcp/connect/start?token=token-1",
      "com.reintersect.mobile:///",
    ),
  );
});

it("answers the request as cancelled", () => {
  const onCancel = jest.fn(() => Promise.resolve());
  const view = renderCard(onCancel);

  fireEvent.press(view.getByTestId("mcpConnectionCancel"));

  expect(onCancel).toHaveBeenCalledWith({ connectorId: "connector-1", outcome: "cancelled" });
});

it("explains a connector that left the workspace and only offers cancel", () => {
  mockConnectors.current = [];
  const view = renderCard();

  expect(view.getByText("This MCP server isn't in your workspace anymore.")).toBeTruthy();
  expect(view.queryByTestId("mcpConnectionConnect")).toBeNull();
  expect(view.getByTestId("mcpConnectionCancel")).toBeTruthy();
});
