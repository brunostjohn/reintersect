/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { MomentReaction } from "./useTrayMomentReactions";
import { fireEvent, render } from "@testing-library/react-native";
import { TrayMomentPanel } from "./TrayMomentPanel";

jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  cn: (...classes: ReadonlyArray<string | false | undefined>) => classes.filter(Boolean).join(" "),
}));
jest.mock("@/components/native/GlassSheet", () => ({
  GlassSheet: ({ open, children }: { open: boolean; children: unknown }) =>
    open ? children : null,
}));
jest.mock("@/components/AvatarWrapper", () => ({ AvatarWrapper: () => null }));
jest.mock("./MomentEmoji", () => ({
  MomentEmoji: ({ emoji }: { emoji: string }) => {
    const { Text } = require("react-native");
    return <Text>{emoji}</Text>;
  },
}));

const reaction = (id: string, emoji: string, own = false): MomentReaction => ({
  id,
  emoji,
  timeMs: 13_000,
  own,
  memberId: `member-${id}`,
  actorName: `Person ${id}`,
  user: null,
});

const MARKERS = [reaction("a", "👍"), reaction("b", "👍", true), reaction("c", "🎉")];
const PERIOD = { startMs: 12_000, endMs: 24_000, timeMs: 13_000, last: false };

it("stays closed until a marker is picked", () => {
  const screen = render(
    <TrayMomentPanel
      period={null}
      markers={MARKERS}
      disabled={false}
      onToggle={jest.fn()}
      onClose={jest.fn()}
    />,
  );

  expect(screen.toJSON()).toBeNull();
});

it("lists each emoji with its count and who reacted, and toggles your reaction", () => {
  const onToggle = jest.fn();
  const screen = render(
    <TrayMomentPanel
      period={PERIOD}
      markers={MARKERS}
      disabled={false}
      onToggle={onToggle}
      onClose={jest.fn()}
    />,
  );

  expect(screen.getByText("0:12–0:24")).toBeTruthy();
  expect(screen.getByText("Person a and Person b")).toBeTruthy();
  expect(screen.getByText("Person c")).toBeTruthy();

  const yours = screen.getByLabelText("Remove your 👍 at 0:13. 2 reactions so far.");
  expect(yours.props.accessibilityState).toMatchObject({ selected: true });

  fireEvent.press(yours);
  expect(onToggle).toHaveBeenCalledWith("👍", 13_000);

  fireEvent.press(screen.getByLabelText("Add 🎉 at 0:13. 1 reaction so far."));
  expect(onToggle).toHaveBeenCalledWith("🎉", 13_000);
});
