/// <reference types="jest" />
import { API_URL } from "@/lib/constants";
import { circleBannerSource } from "./circleBanner";

const headers = { Cookie: "session=secret" };

describe("circleBannerSource", () => {
  it("falls back to the generated banner without credentials", () => {
    expect(
      circleBannerSource({ image: null, imageTransformedAt: null, slug: "frens", headers }),
    ).toEqual({ uri: "https://avatar.vercel.sh/frens" });
  });

  it("asks for the original until the ladder is stamped", () => {
    expect(
      circleBannerSource({
        image: "team-1/banner/abc",
        imageTransformedAt: null,
        slug: "frens",
        headers,
      }),
    ).toEqual({ headers, uri: `${API_URL}/asset/banner/team-1/banner/abc` });
  });

  it("asks for the 2048 webp rung once the ladder is stamped", () => {
    expect(
      circleBannerSource({
        image: "team-1/banner/abc",
        imageTransformedAt: 1_759_000_000_000,
        slug: "frens",
        headers,
      }),
    ).toEqual({ headers, uri: `${API_URL}/asset/banner/team-1/banner/abc?w=2048&f=webp` });
  });
});
