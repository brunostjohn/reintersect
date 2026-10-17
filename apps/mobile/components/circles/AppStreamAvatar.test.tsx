/// <reference types="jest" />
import { render } from "@testing-library/react-native";
import { Image, PixelRatio } from "react-native";
import { wrapApollo } from "@/lib/apolloCdn";
import { AppStreamAvatar } from "./AppStreamAvatar";

jest.mock("@reintersect/ui-react-native", () => ({ RemoteImage: require("react-native").Image }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/brand/ToolkitLogo", () => ({ ToolkitLogo: () => null }));

const avatarKey = "appStreams/stream-1/avatar.png";
const stream = {
  avatarKey,
  avatarUrl: "https://provider.example.com/avatar.png",
  avatarToolkitSlug: "github",
};

afterEach(() => jest.restoreAllMocks());

it.each([null, undefined])("uses the uploaded original before readiness: %s", (stamp) => {
  const screen = render(
    <AppStreamAvatar stream={{ ...stream, avatarTransformedAt: stamp }} size={40} />,
  );

  expect(screen.UNSAFE_getByType(Image).props.source).toEqual({ uri: wrapApollo(avatarKey) });
});

it.each([
  [1, 40, 64],
  [3, 16, 64],
  [3, 40, 128],
  [4, 40, 256],
])("uses a ready variant at %sx for %s points", (density, size, expected) => {
  jest.spyOn(PixelRatio, "get").mockReturnValue(density);

  const screen = render(
    <AppStreamAvatar stream={{ ...stream, avatarTransformedAt: 0 }} size={size} />,
  );

  expect(screen.UNSAFE_getByType(Image).props.source).toEqual({
    uri: wrapApollo(`${avatarKey}__v/w${expected}.webp`),
  });
});

it("returns to the original when a custom image is replaced and awaits transformation", () => {
  const screen = render(
    <AppStreamAvatar stream={{ ...stream, avatarTransformedAt: 1 }} size={40} />,
  );

  screen.rerender(
    <AppStreamAvatar
      stream={{ ...stream, avatarKey: "appStreams/stream-1/new.png", avatarTransformedAt: null }}
      size={40}
    />,
  );

  expect(screen.UNSAFE_getByType(Image).props.source).toEqual({
    uri: wrapApollo("appStreams/stream-1/new.png"),
  });
});

it("does not transform provider avatar URLs", () => {
  const screen = render(
    <AppStreamAvatar stream={{ ...stream, avatarKey: null, avatarTransformedAt: 1 }} size={40} />,
  );

  expect(screen.UNSAFE_getByType(Image).props.source).toEqual({ uri: stream.avatarUrl });
});

it.each<[number | null | undefined, string]>([
  [undefined, ""],
  [null, ""],
  [0, "__v/w128.webp"],
])("uses stream readiness for a stored installed-app icon: %s", (stamp, suffix) => {
  jest.spyOn(PixelRatio, "get").mockReturnValue(3);

  const screen = render(
    <AppStreamAvatar
      stream={{ ...stream, avatarKey: "appIcons/app-1.png", avatarTransformedAt: stamp }}
      size={40}
    />,
  );

  expect(screen.UNSAFE_getByType(Image).props.source).toEqual({
    uri: wrapApollo(`appIcons/app-1.png${suffix}`),
  });
});
