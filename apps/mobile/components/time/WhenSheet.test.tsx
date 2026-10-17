/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ReactNode } from "react";
import type { SheetHeaderProps } from "@/components/native/SheetHeader";
import type { NativeSheetAction } from "@/components/native/types";
import type { WhenPreset } from "./types";
import { m } from "@reintersect/copy/messages";
import { fireEvent, render } from "@testing-library/react-native";
import { Duration } from "effect";
import { WhenSheet } from "./WhenSheet";
import { formatWhen } from "./whenTime";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/activityHome"),
);
jest.mock("@reintersect/ui-react-native", () => {
  const { Text } = require("react-native") as typeof import("react-native");
  return { Text, cn: (...classes: unknown[]) => classes.filter(Boolean).join(" ") };
});
jest.mock("lucide-react-native", () => ({ Check: () => null }));
jest.mock("@/components/native/GlassSheet", () => ({
  GlassSheet: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? children : null,
}));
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
  TextField: (props: object) => {
    const { TextInput } = require("react-native");
    return <TextInput {...props} />;
  },
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: jest.fn() } }));

const NOW = new Date(2026, 8, 27, 14, 17, 0, 0).getTime();

const HOUR = 3_600_000;

type TestPreset = "laterToday" | "untilReply";

const PRESETS: ReadonlyArray<WhenPreset<TestPreset>> = [
  { key: "laterToday", label: m.activity_snooze_later_today(), until: (now) => now + 3 * HOUR },
  { key: "untilReply", label: m.activity_snooze_until_reply(), until: null, separated: true },
];

const renderSheet = () => {
  const onPick = jest.fn();
  const onClose = jest.fn();
  const screen = render(
    <WhenSheet
      open
      onClose={onClose}
      title={m.activity_snooze()}
      label={m.activity_snooze_input_label()}
      placeholder={m.activity_snooze_input_placeholder()}
      tooFar={m.activity_snooze_too_far()}
      max={Duration.days(30)}
      presets={PRESETS}
      onPick={onPick}
      now={() => NOW}
    />,
  );

  return { onClose, onPick, screen };
};

it("applies a preset with its key and resolved time, then closes", () => {
  const { onClose, onPick, screen } = renderSheet();

  fireEvent.press(screen.getByTestId("whenSheetPreset-laterToday"));

  expect(onPick).toHaveBeenCalledWith({
    key: "laterToday",
    source: "preset",
    untilMs: NOW + 3 * HOUR,
  });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("passes no time for a preset that has none", () => {
  const { onPick, screen } = renderSheet();

  fireEvent.press(screen.getByTestId("whenSheetPreset-untilReply"));

  expect(onPick).toHaveBeenCalledWith({ key: "untilReply", source: "preset", untilMs: null });
});

it("keeps the presets and shows the preview and the confirm once the text reads", () => {
  const { screen } = renderSheet();

  expect(screen.queryByTestId("whenSheetConfirm")).toBeNull();

  fireEvent.changeText(screen.getByTestId("whenSheetField"), "in 2h");

  expect(screen.getByText(formatWhen(NOW + 2 * HOUR, NOW))).toBeTruthy();
  expect(screen.getByTestId("whenSheetPreset-laterToday")).toBeTruthy();
  expect(screen.getByTestId("whenSheetPreset-untilReply")).toBeTruthy();
  expect(screen.getByTestId("whenSheetConfirm")).toBeTruthy();
});

it("still applies a preset after typing", () => {
  const { onPick, screen } = renderSheet();

  fireEvent.changeText(screen.getByTestId("whenSheetField"), "in 2h");
  fireEvent.press(screen.getByTestId("whenSheetPreset-laterToday"));

  expect(onPick).toHaveBeenCalledWith({
    key: "laterToday",
    source: "preset",
    untilMs: NOW + 3 * HOUR,
  });
});

it.each(["whenSheetConfirm", "whenSheetFieldPreview"])(
  "applies the typed time from %s",
  (target) => {
    const { onClose, onPick, screen } = renderSheet();

    fireEvent.changeText(screen.getByTestId("whenSheetField"), "in 2h");
    fireEvent.press(screen.getByTestId(target));

    expect(onPick).toHaveBeenCalledWith({ source: "typed", untilMs: NOW + 2 * HOUR });
    expect(onClose).toHaveBeenCalledTimes(1);
  },
);

it("applies the typed time on Return", () => {
  const { onPick, screen } = renderSheet();

  fireEvent.changeText(screen.getByTestId("whenSheetField"), "tomorrow 9am");
  fireEvent(screen.getByTestId("whenSheetField"), "submitEditing");

  expect(onPick).toHaveBeenCalledWith({
    source: "typed",
    untilMs: new Date(2026, 8, 28, 9, 0, 0, 0).getTime(),
  });
});

it.each([
  ["whenever", m.common_time_unparsed()],
  ["in 0", m.common_time_past()],
  ["in 31 days", m.activity_snooze_too_far()],
])("refuses %s, says why and ignores Return", (input, note) => {
  const { onPick, screen } = renderSheet();

  fireEvent.changeText(screen.getByTestId("whenSheetField"), input);
  fireEvent(screen.getByTestId("whenSheetField"), "submitEditing");

  expect(screen.getByText(note)).toBeTruthy();
  expect(screen.queryByTestId("whenSheetConfirm")).toBeNull();
  expect(screen.getByTestId("whenSheetPreset-laterToday")).toBeTruthy();
  expect(onPick).not.toHaveBeenCalled();
});

it("drops the preview and the confirm when the text is cleared", () => {
  const { screen } = renderSheet();

  fireEvent.changeText(screen.getByTestId("whenSheetField"), "tomorrow");
  fireEvent.changeText(screen.getByTestId("whenSheetField"), "  ");

  expect(screen.queryByTestId("whenSheetFieldPreview")).toBeNull();
  expect(screen.queryByTestId("whenSheetFieldNote")).toBeNull();
  expect(screen.queryByTestId("whenSheetConfirm")).toBeNull();
  expect(screen.getByTestId("whenSheetPreset-laterToday")).toBeTruthy();
});
