/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { fireEvent, render } from "@testing-library/react-native";
import { TrayMomentBar } from "./TrayMomentBar";

jest.mock("@reintersect/ui-react-native", () => ({
  EmojiText: require("react-native").Text,
  Text: require("react-native").Text,
  cn: (...classes: ReadonlyArray<string | false | undefined>) => classes.filter(Boolean).join(" "),
}));
jest.mock("@/components/GlassButton", () => ({
  GlassSurface: ({ children }: { children: unknown }) => children,
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/lib/haptics", () => ({ haptics: { tap: jest.fn() } }));
jest.mock("@/components/emoji/EmojiPickerProvider", () => ({
  useEmojiPicker: () => ({ pickEmoji: (select: (emoji: string) => void) => select("🔥") }),
}));

const renderBar = (overrides: Partial<Parameters<typeof TrayMomentBar>[0]> = {}) => {
  const onReact = jest.fn();
  const screen = render(
    <TrayMomentBar
      timeMs={72_000}
      activeEmojis={new Set(["👍"])}
      disabled={false}
      onReact={onReact}
      {...overrides}
    />,
  );

  return { screen, onReact };
};

it("offers reply at the paused moment only when the surface can reply", () => {
  const onReplyAt = jest.fn();
  const withReply = renderBar({ onReplyAt });

  fireEvent.press(withReply.screen.getByLabelText("Reply at 1:12"));
  expect(onReplyAt).toHaveBeenCalledTimes(1);

  const withoutReply = renderBar();
  expect(withoutReply.screen.queryByLabelText("Reply at 1:12")).toBeNull();
});

it("reacts with a quick emoji and marks the ones you already left here", () => {
  const { screen, onReact } = renderBar();

  expect(screen.getByLabelText("React with 👍").props.accessibilityState).toMatchObject({
    selected: true,
  });
  expect(screen.getByLabelText("React with ❤️").props.accessibilityState).toMatchObject({
    selected: false,
  });

  fireEvent.press(screen.getByLabelText("React with ❤️"), {
    nativeEvent: { pageX: 40, pageY: 300 },
  });
  expect(onReact).toHaveBeenCalledWith("❤️", "overlay_quick", { pageX: 40, pageY: 300 });
});

it("picks any emoji from the picker", () => {
  const { screen, onReact } = renderBar();

  fireEvent.press(screen.getByLabelText("Add reaction"));
  expect(onReact).toHaveBeenCalledWith("🔥", "overlay_picker");
});
