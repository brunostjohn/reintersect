/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ActiveCustomStatus } from "@reintersect/effect/schema";
import type { ReactNode } from "react";
import type { SheetHeaderProps } from "@/components/native/SheetHeader";
import type { NativeMenuItem, NativeSheetAction } from "@/components/native/types";
import type { WhenTypedChoice } from "@/components/time/types";
import { m } from "@reintersect/copy/messages";
import { act, fireEvent, render } from "@testing-library/react-native";
import { CustomStatusForm } from "./CustomStatusForm";

const NOW = Date.UTC(2026, 9, 13, 9, 30);
const END_OF_TODAY = Date.UTC(2026, 9, 13, 23, 59, 59, 999);
const HOUR = 3_600_000;
const TYPED_UNTIL_MS = NOW + 5 * HOUR;

const mockSetCustomStatus = jest.fn();
const mockClearCustomStatus = jest.fn();
const mockClearAfterItems: { current: ReadonlyArray<NativeMenuItem> } = { current: [] };

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/memberStatus"),
);
jest.mock("@/lib/calendarTime", () => ({ CLOCK_HOUR_OPTIONS: {} }));
jest.mock("@reintersect/ui-react-native", () => {
  const { Text } = require("react-native") as typeof import("react-native");
  return { Text, cn: (...classes: unknown[]) => classes.filter(Boolean).join(" ") };
});
jest.mock("lucide-react-native", () => ({ ChevronDown: () => null, SmilePlus: () => null }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/native/SheetHeader", () => {
  const { Pressable, Text, View } = require("react-native") as typeof import("react-native");
  const action = (props: NativeSheetAction | undefined) =>
    props === undefined ? null : (
      <Pressable accessibilityLabel={props.label} onPress={props.onPress} testID={props.testID} />
    );
  return {
    SheetHeader: (props: SheetHeaderProps) => (
      <View>
        <Text>{props.title}</Text>
        {action(props.cancel)}
        {action(props.confirm)}
      </View>
    ),
  };
});
jest.mock("@/components/native/TextField", () => ({
  TextField: ({ testID, value, onChangeText }: Record<string, unknown>) => {
    const { TextInput } = require("react-native");
    return <TextInput testID={testID} value={value} onChangeText={onChangeText} />;
  },
}));
jest.mock("@/components/profileCard/StatusGlyph", () => ({
  StatusGlyph: ({ emoji }: { emoji: string }) => {
    const { Text } = require("react-native") as typeof import("react-native");
    return <Text>{emoji}</Text>;
  },
}));
jest.mock("@/components/emoji/EmojiPickerProvider", () => ({
  useEmojiPicker: () => ({ pickEmoji: (apply: (emoji: string) => void) => apply("🎉") }),
}));
jest.mock("@/components/menus/NativeDropdown", () => ({
  NativeDropdown: ({
    items,
    children,
  }: {
    items: ReadonlyArray<NativeMenuItem>;
    children: ReactNode;
  }) => {
    mockClearAfterItems.current = items;
    return children;
  },
}));
jest.mock("@/components/time/useWhenField", () => ({ useWhenField: () => ({}) }));
jest.mock("@/components/time/WhenField", () => ({
  WhenField: ({
    onSubmit,
    testID,
  }: {
    onSubmit: (choice: WhenTypedChoice) => void;
    testID: string;
  }) => {
    const { Pressable } = require("react-native") as typeof import("react-native");
    return (
      <Pressable
        testID={testID}
        onPress={() => onSubmit({ source: "typed", untilMs: mockTypedUntil() })}
      />
    );
  },
}));
jest.mock("@/lib/haptics", () => ({ haptics: { select: jest.fn() } }));
jest.mock("./useStatusMutations", () => ({
  useStatusMutations: () => ({
    setCustomStatus: mockSetCustomStatus,
    clearCustomStatus: mockClearCustomStatus,
    setPresenceOverride: jest.fn(),
  }),
}));

const mockTypedUntil = () => TYPED_UNTIL_MS;

const renderForm = (status: ActiveCustomStatus | null = null) => {
  const onClose = jest.fn();
  const screen = render(<CustomStatusForm status={status} timeZone="UTC" onClose={onClose} />);

  return { onClose, screen };
};

const clearAfterItem = (label: string) =>
  mockClearAfterItems.current
    .flatMap((group) => group.submenu ?? [])
    .find((item) => item.label === label);

const nowSpy = jest.spyOn(Date, "now");

beforeEach(() => {
  jest.clearAllMocks();
  nowSpy.mockReturnValue(NOW);
});

afterAll(() => {
  nowSpy.mockRestore();
});

it("saves nothing while the draft is empty", () => {
  const { onClose, screen } = renderForm();

  fireEvent.press(screen.getByTestId("customStatusSave"));

  expect(mockSetCustomStatus).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByTestId("customStatusPresets")).toBeTruthy();
  expect(screen.queryByTestId("customStatusClear")).toBeNull();
});

it("fills a suggestion with its emoji, text and clear-after, then saves it", () => {
  const { onClose, screen } = renderForm();

  fireEvent.press(screen.getByTestId("customStatusPreset-today"));

  expect(screen.queryByTestId("customStatusPresets")).toBeNull();

  fireEvent.press(screen.getByTestId("customStatusSave"));

  expect(mockSetCustomStatus).toHaveBeenCalledWith({
    emoji: "🤒",
    text: m.member_status_preset_sick(),
    until: END_OF_TODAY,
    duration: "today",
    source: "preset",
  });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("defaults a text-only status to the speech emoji and Today", () => {
  const { screen } = renderForm();

  fireEvent.changeText(screen.getByTestId("customStatusText"), "  Heads down  ");
  fireEvent.press(screen.getByTestId("customStatusSave"));

  expect(mockSetCustomStatus).toHaveBeenCalledWith({
    emoji: "💬",
    text: "Heads down",
    until: END_OF_TODAY,
    duration: "today",
    source: "preset",
  });
});

it("saves an emoji-only status picked from the emoji picker with the chosen duration", () => {
  const { screen } = renderForm();

  fireEvent.press(screen.getByTestId("customStatusEmoji"));
  act(() => clearAfterItem(m.member_status_duration_1h())?.onPress?.());
  fireEvent.press(screen.getByTestId("customStatusSave"));

  expect(mockSetCustomStatus).toHaveBeenCalledWith({
    emoji: "🎉",
    text: null,
    until: NOW + HOUR,
    duration: "1h",
    source: "preset",
  });
});

it("saves a typed clear-after time from Custom", () => {
  const { screen } = renderForm();

  fireEvent.changeText(screen.getByTestId("customStatusText"), "Out for lunch");

  expect(screen.queryByTestId("customStatusUntilField")).toBeNull();

  act(() => clearAfterItem(m.mobile_status_until_custom())?.onPress?.());
  fireEvent.press(screen.getByTestId("customStatusUntilField"));

  expect(screen.queryByTestId("customStatusUntilField")).toBeNull();
  expect(clearAfterItem(m.mobile_status_until_custom())?.checked).toBe(true);

  fireEvent.press(screen.getByTestId("customStatusSave"));

  expect(mockSetCustomStatus).toHaveBeenCalledWith({
    emoji: "💬",
    text: "Out for lunch",
    until: TYPED_UNTIL_MS,
    source: "typed",
  });
});

it("keeps the time an existing status clears at unless another is chosen", () => {
  const kept = NOW + 2 * HOUR;
  const { screen } = renderForm({ emoji: "🌴", text: "On holiday", until: kept });

  expect(screen.queryByTestId("customStatusPresets")).toBeNull();

  fireEvent.press(screen.getByTestId("customStatusSave"));

  expect(mockSetCustomStatus).toHaveBeenCalledWith({
    emoji: "🌴",
    text: "On holiday",
    until: kept,
  });
});

it("clears an existing status and closes", () => {
  const { onClose, screen } = renderForm({ emoji: "🌴", text: "On holiday", until: null });

  fireEvent.press(screen.getByTestId("customStatusClear"));

  expect(mockClearCustomStatus).toHaveBeenCalledTimes(1);
  expect(mockSetCustomStatus).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalledTimes(1);
});
