/// <reference types="jest" />

import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash/core";
import { render } from "@testing-library/react-native";
import { useReducedMotion } from "react-native-reanimated";
import { Circle, Path } from "react-native-svg";
import { Blobatar, blobatarPalette, LiveBlobatar } from "./Blobatar";

jest.mock("react-native-reanimated", () => ({ useReducedMotion: jest.fn(() => false) }));
jest.mock("@blobatar/react-native/animated", () => {
  const { createElement } = jest.requireActual<typeof import("react")>("react");
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");

  return { AnimatedBlobatar: () => createElement(View, { testID: "animatedBlobatar" }) };
});

const CONVERSATION_ID = "cmao46f7y0000slj3wzgzqbb2";

it("takes the head colour from the facehash palette like the web avatar", () => {
  expect(blobatarPalette(CONVERSATION_ID)).toEqual({
    head: getColor(DEFAULT_COLORS, stringHash(CONVERSATION_ID)),
    eye: "#000000",
  });
});

it("paints the figure with the seeded palette", () => {
  const screen = render(<Blobatar id={CONVERSATION_ID} size={32} />);
  const fills = [
    ...screen.UNSAFE_queryAllByType(Path),
    ...screen.UNSAFE_queryAllByType(Circle),
  ].map((mark) => mark.props.fill);

  expect(fills).toContain(blobatarPalette(CONVERSATION_ID).head);
  expect(fills).toContain("#000000");
});

it("only runs the idle loop while active and motion is allowed", () => {
  const still = render(<LiveBlobatar id={CONVERSATION_ID} active={false} />);
  expect(still.queryByTestId("animatedBlobatar")).toBeNull();

  const live = render(<LiveBlobatar id={CONVERSATION_ID} active />);
  expect(live.getByTestId("animatedBlobatar")).toBeTruthy();

  jest.mocked(useReducedMotion).mockReturnValue(true);
  const reduced = render(<LiveBlobatar id={CONVERSATION_ID} active />);
  expect(reduced.queryByTestId("animatedBlobatar")).toBeNull();
});
