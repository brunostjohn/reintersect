/// <reference types="jest" />

import { fireEvent, render } from "@testing-library/react-native";
import { safeAgentLink } from "./AgentLink";
import { AgentToolResult } from "./AgentToolResult";

jest.mock("@/components/native/Icon", () => ({ Icon: () => null, useIconColor: () => "#000000" }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn() }));
jest.mock("@reintersect/ui-react-native", () => ({ Text: require("react-native").Text }));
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
jest.mock("@/components/agents/AgentMarkdown", () => ({ AgentMarkdown: () => null }));
jest.mock("@/components/agents/AgentAppObjectMark", () => ({ AgentAppObjectMark: () => null }));
jest.mock("@/components/agents/connectors/AgentSearchConnector", () => ({
  SearchConnectorDetail: () => null,
}));
jest.mock("@/components/agents/connectors/AgentConnectorExecute", () => {
  const { View } = require("react-native");

  return { AgentConnectorExecute: () => <View testID="connector-execute" /> };
});
jest.mock("@/lib/effect/client", () => ({
  eq: {
    queryOptions: (options: unknown) => options,
    mutationOptions: (options: unknown) => options,
  },
}));
jest.mock("@/lib/effect/rpc", () => ({
  AgentApprovalsRPCClient: {},
  ConnectionsRPCClient: {},
  ModelRPCClient: {},
}));
jest.mock("@/components/agents/useChainItemDetail", () => ({
  useChainItemDetail: jest.fn(),
  loadStoredOutput: jest.fn(),
}));

it("shows streamed coding command output and a denied tool reason", () => {
  const command = render(
    <AgentToolResult
      part={{
        type: "dynamic-tool",
        toolName: "RunCommand",
        state: "output-available",
        output: { commandId: "cmd-1", command: "pwd", status: "completed", output: "/worktree" },
      }}
    />,
  );
  fireEvent.press(command.getByRole("button"));
  expect(command.getByText("/worktree")).toBeTruthy();
  command.unmount();

  const denied = render(
    <AgentToolResult
      part={{
        type: "dynamic-tool",
        toolName: "RunCommand",
        state: "output-denied",
        errorText: "The user denied this command.",
      }}
    />,
  );
  fireEvent.press(denied.getByRole("button"));
  expect(denied.getByText("The user denied this command.")).toBeTruthy();
});

it("rejects active content URLs before native or browser navigation", () => {
  expect(safeAgentLink("javascript:alert(1)")).toBeNull();
  expect(safeAgentLink("data:text/html,hello")).toBeNull();
  expect(safeAgentLink("https://example.com/read")).toBe("https://example.com/read");
});

it.each([
  {
    type: "tool-ViewAsset",
    state: "output-available",
    input: undefined,
    output: { fileName: "deck.pdf", range: {} },
  },
  { type: "tool-FindInAsset", state: "output-available", input: undefined, output: undefined },
  {
    type: "tool-MarkTodoDone",
    state: "output-available",
    input: {},
    output: { todos: [undefined, {}] },
  },
  {
    type: "tool-ReadFile",
    state: "output-available",
    input: undefined,
    output: { content: undefined },
  },
  {
    type: "tool-EditFile",
    state: "output-available",
    input: { path: "a.ts" },
    output: { changes: [{}] },
  },
  {
    type: "tool-RunCommand",
    state: "output-available",
    input: {},
    output: { status: "completed" },
  },
  {
    type: "tool-ExecuteConnectorTools",
    state: "output-available",
    input: undefined,
    output: { outputStored: true },
  },
])("renders an incomplete $type payload without crashing", (part) => {
  const view = render(<AgentToolResult part={part} />);

  expect(view.toJSON()).toBeTruthy();
  expect(JSON.stringify(view.toJSON())).not.toMatch(/undefined|NaN/);
  view.unmount();
});
