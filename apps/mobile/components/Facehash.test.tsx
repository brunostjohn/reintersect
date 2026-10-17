/// <reference types="jest" />

import { computeFacehash, DEFAULT_COLORS, FACE_SVG_DATA } from "@reintersect/facehash/core";
import { render } from "@testing-library/react-native";
import { Path, Rect, Text as SvgText } from "react-native-svg";
import { Facehash, facehashInitials } from "./Facehash";

const mockRaster: { image: unknown } = { image: undefined };

jest.mock("./facehashRaster", () => ({
  facehashRasters: { capture: () => () => undefined, get: () => mockRaster.image },
}));
jest.mock("expo-image", () => ({ Image: () => null }));

const SEEDED_MEMBER_ID = "cmao46f7y0000slj3wzgzqbb2";

it("paints the colour and face the shared facehash core picks for the id", () => {
  const expected = computeFacehash({ name: SEEDED_MEMBER_ID });
  const screen = render(<Facehash id={SEEDED_MEMBER_ID} initials="BS" size={40} />);

  const [background] = screen.UNSAFE_getAllByType(Rect);
  const faceDefinitions = screen.UNSAFE_getAllByType(Path).map((path) => path.props.d);

  expect(background?.props.fill).toBe(DEFAULT_COLORS[expected.colorIndex]);
  expect(faceDefinitions).toEqual(FACE_SVG_DATA[expected.faceType].paths);
});

it("draws the initials on the face plane only when they are given", () => {
  const withInitials = render(<Facehash id={SEEDED_MEMBER_ID} initials="BS" size={40} />);
  const withoutInitials = render(<Facehash id={SEEDED_MEMBER_ID} size={40} />);

  expect(withInitials.UNSAFE_getByType(SvgText).props.children).toBe("BS");
  expect(withoutInitials.UNSAFE_queryAllByType(SvgText)).toHaveLength(0);
});

it("draws the cached raster in place of the Svg once the face has been rasterised", () => {
  mockRaster.image = { width: 120 };

  const screen = render(<Facehash id={SEEDED_MEMBER_ID} initials="BS" size={40} />);

  expect(screen.UNSAFE_queryAllByType(Rect)).toHaveLength(0);
  mockRaster.image = undefined;
});

it("keeps the Svg for a size it can't key", () => {
  mockRaster.image = { width: 120 };

  const screen = render(<Facehash id={SEEDED_MEMBER_ID} initials="BS" />);

  expect(screen.UNSAFE_getAllByType(Rect).length).toBeGreaterThan(0);
  mockRaster.image = undefined;
});

it("takes the first letter of the first two words like the web avatar", () => {
  expect(facehashInitials("Bruno St John")).toBe("BS");
  expect(facehashInitials("  ada   lovelace ")).toBe("AL");
  expect(facehashInitials("")).toBe("");
});
