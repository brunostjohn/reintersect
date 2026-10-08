/// <reference types="jest" />

import type { ReactNode } from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { LimitScheduleSetting } from "./LimitScheduleSetting";

const mockMutate = jest.fn();
const mockSetLimitSchedule = jest.fn((args: unknown) => ({ setLimitSchedule: args }));
const mockSettle = jest.fn();
const mockSchedule = {
  current: undefined as
    | undefined
    | { enabled: boolean; resetMinute: number; weekdays: number[]; providers: string[] },
};

jest.mock("@reintersect/database/zero/react", () => ({
  useZero: () => ({ mutate: mockMutate }),
  useQuery: (query: { name: string }) =>
    query.name === "limitSchedule"
      ? [mockSchedule.current, { type: "complete" }]
      : [
          [
            { id: "claude", provider: "AnthropicClaudeCode", refreshFailedAt: null },
            { id: "codex", provider: "OpenAICodex", refreshFailedAt: null },
          ],
          { type: "complete" },
        ],
}));
jest.mock("@reintersect/zero", () => ({
  queries: {
    ai: {
      modelProviders: () => ({ name: "modelProviders" }),
      limitSchedule: () => ({ name: "limitSchedule" }),
    },
  },
  mutators: { ai: { setLimitSchedule: (args: unknown) => mockSetLimitSchedule(args) } },
}));
jest.mock("@/components/settings/agents/circleAgentModels", () => ({
  settleSettingMutation: (result: unknown) => mockSettle(result),
}));
jest.mock("@/lib/calendarTime", () => ({ CLOCK_HOUR_OPTIONS: {} }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: jest.fn(), error: jest.fn() } }));
jest.mock("@/components/brand/BrandLogo", () => ({
  BrandLogo: () => null,
  MODEL_PROVIDER_BRANDS: {},
}));
jest.mock("@reintersect/ui-react-native", () => ({
  Checkbox: () => null,
  Text: require("react-native").Text,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));
jest.mock("@/components/settings/GroupedRows", () => ({
  GroupedSwitchRow: ({
    testID,
    value,
    onValueChange,
  }: {
    testID: string;
    value: boolean;
    onValueChange: (value: boolean) => void;
  }) => {
    const { Pressable } = require("react-native");
    return (
      <Pressable
        testID={testID}
        accessibilityState={{ checked: value }}
        onPress={() => onValueChange(!value)}
      />
    );
  },
}));
jest.mock("@/components/settings/SettingsControls", () => ({
  SettingsMessageRow: () => null,
  SettingsValueRow: ({
    testID,
    description,
    onChange,
  }: {
    testID: string;
    description: string;
    onChange: (value: string) => void;
  }) => {
    const { Pressable, Text } = require("react-native");
    return (
      <Pressable testID={testID} onPress={() => onChange("1380")}>
        <Text>{description}</Text>
      </Pressable>
    );
  },
}));
jest.mock("@/components/settings/SettingsScaffold", () => {
  const { View, Text } = require("react-native");
  return {
    SettingsCard: ({ children }: { children: ReactNode }) => <View>{children}</View>,
    SettingsRowDivider: () => null,
    SettingsSectionLabel: ({ children }: { children: string }) => <Text>{children}</Text>,
  };
});

beforeEach(() => {
  mockMutate.mockReset();
  mockSetLimitSchedule.mockClear();
  mockSchedule.current = undefined;
});

const savedDraft = () => mockSetLimitSchedule.mock.calls.at(-1)?.[0];

it("turns the schedule on with the weekday default for every eligible account", () => {
  const screen = render(<LimitScheduleSetting />);

  expect(screen.queryByTestId("limitScheduleReset")).toBeNull();
  fireEvent.press(screen.getByTestId("limitScheduleSwitch"));

  expect(savedDraft()).toMatchObject({
    enabled: true,
    resetMinute: 660,
    weekdays: [1, 2, 3, 4, 5],
    providers: ["AnthropicClaudeCode", "OpenAICodex"],
  });
  expect(mockSettle).toHaveBeenCalled();
});

it("saves each edit to an enabled schedule", () => {
  mockSchedule.current = {
    enabled: true,
    resetMinute: 120,
    weekdays: [1, 2],
    providers: ["AnthropicClaudeCode", "OpenAICodex"],
  };
  const screen = render(<LimitScheduleSetting />);

  expect(screen.getByText(/the night before/)).toBeTruthy();
  fireEvent.press(screen.getByTestId("limitScheduleReset"));
  expect(savedDraft()).toMatchObject({ resetMinute: 1380 });

  fireEvent.press(screen.getByTestId("limitScheduleDay-6"));
  expect(savedDraft()).toMatchObject({ weekdays: [1, 2, 6] });

  fireEvent.press(screen.getByLabelText("OpenAI Codex"));
  expect(savedDraft()).toMatchObject({ providers: ["AnthropicClaudeCode"] });
});
