/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { render } from "@testing-library/react-native";
import { Text } from "react-native";
import { AgentFeatureGate } from "./AgentFeatureGate";

const mockReplace = jest.fn();
const mockEnabled = jest.fn<null | boolean, []>();

jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock("@reintersect/ui-react-native", () => ({ Text: require("react-native").Text }));
jest.mock("@/components/PosthogTracker", () => ({ useAgentsEnabled: () => mockEnabled() }));

beforeEach(() => {
  mockReplace.mockClear();
  mockEnabled.mockReset();
});

it("keeps the permanent Agents tab present when the settled flag is missing", () => {
  mockEnabled.mockReturnValue(false);
  const screen = render(
    <AgentFeatureGate>
      <Text>Agent list</Text>
    </AgentFeatureGate>,
  );

  expect(screen.getByText("Agents are not available in this workspace.")).toBeTruthy();
  expect(screen.queryByText("Agent list")).toBeNull();
  expect(mockReplace).not.toHaveBeenCalled();
});

it("uses an explicit Home destination for disabled conversation deep links", () => {
  mockEnabled.mockReturnValue(false);
  render(
    <AgentFeatureGate returnTo="/(app)/(tabs)/(home)">
      <Text>Conversation</Text>
    </AgentFeatureGate>,
  );

  expect(mockReplace).toHaveBeenCalledWith("/(app)/(tabs)/(home)");
});
