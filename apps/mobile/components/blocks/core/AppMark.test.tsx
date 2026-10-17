/// <reference types="jest" />
import { render } from "@testing-library/react-native";
import { Image, PixelRatio } from "react-native";
import { wrapApollo } from "@/lib/apolloCdn";
import { AppMark } from "./AppMark";

jest.mock("expo-image", () => ({ Image: require("react-native").Image }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));

const ICON = "appIcons/app-1/code/icon.png";

afterEach(() => jest.restoreAllMocks());

it.each([null, undefined])("shows the original icon before it is rendered: %s", (stamp) => {
  const screen = render(<AppMark src={wrapApollo(ICON)} imageTransformedAt={stamp} size="row" />);

  expect(screen.UNSAFE_getByType(Image).props.source).toEqual({ uri: wrapApollo(ICON) });
});

it.each([
  [2, "chip", 64],
  [3, "label", 64],
  [3, "row", 128],
] as const)("uses the rendered rung at %sx for a %s mark", (density, size, rung) => {
  jest.spyOn(PixelRatio, "get").mockReturnValue(density);

  const screen = render(<AppMark src={wrapApollo(ICON)} imageTransformedAt={0} size={size} />);

  expect(screen.UNSAFE_getByType(Image).props.source).toEqual({
    uri: wrapApollo(`${ICON}__v/w${rung}.webp`),
  });
});

it("never ladders an icon hosted elsewhere", () => {
  const remote = "https://example.com/icon.png";
  const screen = render(<AppMark src={remote} imageTransformedAt={0} size="row" />);

  expect(screen.UNSAFE_getByType(Image).props.source).toEqual({ uri: remote });
});
