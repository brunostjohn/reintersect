/// <reference types="jest" />

import type { AgentActivityPart } from "@/components/agents/AgentToolDetail";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import { AgentSearchConnector } from "./AgentSearchConnector";

const mockPush = jest.fn();
const mockOpenAuth = jest.fn((_url: string, _redirect: string) =>
  Promise.resolve({ type: "cancel" }),
);
const mockStartConnection = jest.fn((_target: unknown) =>
  Promise.resolve({
    url: "https://api.reintersect.com/integrations/mcp/connect/start?token=token-1",
  }),
);
const mockCatalogConnections: { current: readonly unknown[] } = { current: [] };
const mockAdmin = { current: true };

jest.mock("@/components/native/Icon", () => ({ Icon: () => null, useIconColor: () => "#000000" }));
jest.mock("@reintersect/ui-react-native", () => {
  const { Text: NativeText } = jest.requireActual("react-native");

  return { Text: NativeText, cn: (...classes: unknown[]) => classes.filter(Boolean).join(" ") };
});
jest.mock("expo-image", () => ({ Image: () => null }));
jest.mock("react-native-reanimated", () => {
  const passthrough = (value: unknown) => value;

  return {
    __esModule: true,
    default: { View: require("react-native").View },
    Easing: { bezier: () => passthrough, cubic: passthrough, out: () => passthrough },
    useAnimatedStyle: (updater: () => unknown) => updater(),
    useReducedMotion: () => true,
    useSharedValue: (value: unknown) => ({ get: () => value, set: () => undefined }),
    withTiming: passthrough,
  };
});
jest.mock("react-native-worklets", () => ({ scheduleOnRN: jest.fn() }));
jest.mock("@/components/brand/ToolkitLogo", () => ({ ToolkitLogo: () => null }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("expo-web-browser", () => ({
  openAuthSessionAsync: (url: string, redirect: string) => mockOpenAuth(url, redirect),
}));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@/lib/toast", () => ({ showToast: jest.fn() }));
jest.mock("@/lib/haptics", () => ({ haptics: { tap: jest.fn() } }));
jest.mock("@/hooks/useMe", () => ({ useMe: () => ({ isAdminOrOwner: mockAdmin.current }) }));
jest.mock("@/hooks/agents/useToolkitName", () => ({
  useToolkitName: (slug: string) => `${slug.slice(0, 1).toUpperCase()}${slug.slice(1)}`,
}));
jest.mock("@/lib/effect/client", () => ({
  eq: {
    queryOptions: (options: unknown) => options,
    mutationOptions: (options: unknown) => options,
  },
}));
jest.mock("@/lib/effect/rpc", () => ({ ConnectionsRPCClient: {}, McpConnectorsRPCClient: {} }));
jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: mockCatalogConnections.current, isPending: false }),
  useMutation: () => ({ mutateAsync: (target: unknown) => mockStartConnection(target) }),
}));
jest.mock("@reintersect/zero", () => ({
  queries: {
    mcpConnectors: { workspace: () => "connectors" },
    mcpConnections: { mine: () => "connections" },
  },
}));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (query: string | undefined) => {
    if (query === "connectors")
      return [
        [{ id: "connector-1", slug: "acme", name: "Acme MCP", app: null }],
        { type: "complete" },
      ];
    if (query === "connections") return [[], { type: "complete" }];

    return [undefined, undefined];
  },
}));

const searchPart = (output: unknown): AgentActivityPart => ({
  type: "tool-SearchConnectorTools",
  state: "output-available",
  input: { queries: [{ use_case: "list my open issues" }, { use_case: "book a room" }] },
  output,
});

const NEW_OUTPUT = {
  successful: true,
  error: null,
  data: {
    results: [
      {
        index: 0,
        use_case: "list my open issues",
        primary_tool_slugs: ["LINEAR_LIST_ISSUES"],
        related_tool_slugs: [],
        toolkits: ["linear", "acme"],
      },
      {
        index: 1,
        use_case: "book a room",
        primary_tool_slugs: [],
        related_tool_slugs: [],
        toolkits: [],
      },
    ],
    tool_schemas: {},
    toolkit_connection_statuses: [
      {
        toolkit: "gmail",
        source: "composio",
        has_active_connection: true,
        auth_type: "workspace",
        healthy: false,
        status_message: "Ask the member to reconnect.",
      },
    ],
    connect_suggestions: [
      { toolkit: "notion", source: "composio", name: "Notion", reason: "Call createConnection." },
      { toolkit: "acme", source: "mcp", name: "Acme MCP", reason: "Call createConnection." },
    ],
  },
};

const renderSearch = (part: AgentActivityPart) =>
  render(<AgentSearchConnector part={part} fallback={<Text testID="fallback">old</Text>} />);

beforeEach(() => {
  mockPush.mockClear();
  mockOpenAuth.mockClear();
  mockStartConnection.mockClear();
  mockCatalogConnections.current = [];
  mockAdmin.current = true;
});

it("keeps old search outputs on the existing row", () => {
  const view = renderSearch(
    searchPart({ successful: true, data: { results: [{ use_case: "send an email" }] } }),
  );

  expect(view.getByTestId("fallback")).toBeTruthy();
});

it("lists the use cases and the apps found for each", () => {
  const view = renderSearch(searchPart(NEW_OUTPUT));

  expect(view.queryByTestId("searchConnectorFindings")).toBeNull();

  fireEvent.press(view.getByLabelText("Searched for 2 tools"));

  expect(view.getByTestId("searchConnectorFindings")).toBeTruthy();
  expect(view.getByText("Linear")).toBeTruthy();
  expect(view.getAllByText("Acme MCP").length).toBeGreaterThan(0);
  expect(view.getByText("No connected app fits this yet.")).toBeTruthy();
});

it("reads a lone use case mid-sentence and keeps an app name the search found", () => {
  const lowered = renderSearch({
    ...searchPart(NEW_OUTPUT),
    input: { queries: [{ use_case: "List my open issues" }] },
  });

  expect(lowered.getByLabelText("Searched for a tool that can list my open issues")).toBeTruthy();

  lowered.unmount();

  const named = renderSearch({
    ...searchPart(NEW_OUTPUT),
    input: { queries: [{ use_case: "Linear issues assigned to me" }] },
  });

  expect(
    named.getByLabelText("Searched for a tool that can Linear issues assigned to me"),
  ).toBeTruthy();
});

it("offers connect and reconnect for suggestions and unhealthy connections", async () => {
  const view = renderSearch(searchPart(NEW_OUTPUT));

  expect(view.getByText("Notion isn't connected yet")).toBeTruthy();
  expect(view.getByText("Gmail needs reconnecting")).toBeTruthy();

  fireEvent.press(view.getByTestId("searchConnectorTargetAction-notion"));

  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/settings/agents/connectors",
    params: { toolkitSlug: "notion" },
  });

  fireEvent.press(view.getByTestId("searchConnectorTargetAction-gmail"));

  expect(mockPush).toHaveBeenLastCalledWith({
    pathname: "/settings/agents/workspace/connectors",
    params: { toolkitSlug: "gmail" },
  });

  fireEvent.press(view.getByTestId("searchConnectorTargetAction-acme"));

  expect(mockStartConnection).toHaveBeenCalledWith({ connectorId: "connector-1" });
  await waitFor(() =>
    expect(mockOpenAuth).toHaveBeenCalledWith(
      "https://api.reintersect.com/integrations/mcp/connect/start?token=token-1",
      "com.reintersect.mobile:///",
    ),
  );
});

it("shows connected apps as done and asks members to find an admin for workspace apps", () => {
  mockCatalogConnections.current = [{ toolkitSlug: "notion", status: "ACTIVE" }];
  mockAdmin.current = false;
  const view = renderSearch(searchPart(NEW_OUTPUT));

  expect(view.queryByTestId("searchConnectorTargetAction-notion")).toBeNull();
  expect(view.getByText("Connected")).toBeTruthy();
  expect(view.queryByTestId("searchConnectorTargetAction-gmail")).toBeNull();
  expect(view.getByText("Ask a workspace admin to reconnect Gmail.")).toBeTruthy();
});
