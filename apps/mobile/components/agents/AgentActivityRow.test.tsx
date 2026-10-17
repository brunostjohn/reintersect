/// <reference types="jest" />

import { fireEvent, render } from "@testing-library/react-native";
import { Wrench } from "lucide-react-native";
import { Text } from "react-native";
import { ListRowKeyContext } from "@/lib/lists/listRowKey";
import { AgentActivityRow } from "./AgentActivityRow";

jest.mock("@/components/native/Icon", () => ({ Icon: () => null, useIconColor: () => "#000000" }));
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

const rowUnder = (rowKey: string | undefined) => (
  <ListRowKeyContext.Provider value={rowKey}>
    <AgentActivityRow icon={Wrench} title="Ran a command">
      <Text>Command output</Text>
    </AgentActivityRow>
  </ListRowKeyContext.Provider>
);

it("collapses when its list container is reused for another row", () => {
  const screen = render(rowUnder("row-a"));

  fireEvent.press(screen.getByLabelText("Ran a command"));
  expect(screen.getByText("Command output")).toBeTruthy();

  screen.rerender(rowUnder("row-b"));

  expect(screen.queryByText("Command output")).toBeNull();
  expect(screen.getByLabelText("Ran a command").props.accessibilityState).toMatchObject({
    expanded: false,
  });
});

it("stays open across renders of the same row and outside any list", () => {
  const screen = render(rowUnder(undefined));

  fireEvent.press(screen.getByLabelText("Ran a command"));
  screen.rerender(rowUnder(undefined));

  expect(screen.getByText("Command output")).toBeTruthy();
});
