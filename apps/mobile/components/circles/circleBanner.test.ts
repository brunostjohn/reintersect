/// <reference types="jest" />
import { PixelRatio } from "react-native";
import { API_URL } from "@/lib/constants";
import { circleBannerSource } from "./circleBanner";

const image = "team-1/banner/abc";

const headers = { Cookie: "session" };

beforeEach(() => jest.spyOn(PixelRatio, "get").mockReturnValue(3));

afterEach(() => jest.restoreAllMocks());

describe("circleBannerSource", () => {
  it("falls back to the generated banner without credentials", () => {
    expect(
      circleBannerSource({
        image: null,
        imageTransformedAt: null,
        slug: "frens",
        width: 390,
        headers,
      }),
    ).toEqual({ uri: "https://avatar.vercel.sh/frens" });
  });

  it.each([null, undefined])("uses the original until the banner stamp is ready: %s", (stamp) => {
    expect(
      circleBannerSource({
        image,
        imageTransformedAt: stamp,
        slug: "frens",
        width: 390,
        headers,
      }),
    ).toEqual({ headers, uri: `${API_URL}/asset/banner/${image}` });
  });

  it("uses a physical-pixel banner rung only after transformation", () => {
    expect(
      circleBannerSource({
        image,
        imageTransformedAt: 1_759_000_000_000,
        slug: "frens",
        width: 390,
        headers,
      }),
    ).toEqual({ headers, uri: `${API_URL}/asset/banner/${image}?w=2048&f=webp` });
  });

  it("uses a smaller generated rung for narrower surfaces", () => {
    expect(
      circleBannerSource({
        image,
        imageTransformedAt: 1,
        slug: "frens",
        width: 240,
        headers,
      }),
    ).toEqual({ headers, uri: `${API_URL}/asset/banner/${image}?w=1024&f=webp` });
  });

  it.each(["https://images.example.com/banner.png", "file:///banner.jpg", "blob:preview"])(
    "preserves an external or local banner without credentials: %s",
    (uri) => {
      expect(
        circleBannerSource({
          image: uri,
          imageTransformedAt: 1,
          slug: "frens",
          width: 390,
          headers,
        }),
      ).toEqual({ uri });
    },
  );

  it("uses smaller generated banners on low-density devices", () => {
    jest.spyOn(PixelRatio, "get").mockReturnValue(1);

    expect(
      circleBannerSource({ image, imageTransformedAt: 1, slug: "frens", width: 390, headers }),
    ).toEqual({ headers, uri: `${API_URL}/asset/banner/${image}?w=512&f=webp` });
  });
});
