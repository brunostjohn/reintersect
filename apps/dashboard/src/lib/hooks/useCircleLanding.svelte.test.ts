import { describe, expect, it, vi } from "vitest";
import {
  circleLandingPath,
  GENERAL_CIRCLE_SLUG,
  HOME_LANDING_PATH,
  type LandingCircle,
  resolveLandingCircle,
  useCircleLanding,
} from "./useCircleLanding.svelte";

vi.mock("@reintersect/zero", () => ({ queries: { circles: {} } }));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({ complete: true, current: undefined }),
}));

const circle = (slug: string, visibility: LandingCircle["visibility"]): LandingCircle => ({
  emoji: "🌱",
  name: slug,
  slug,
  visibility,
});

describe("resolveLandingCircle", () => {
  it("picks the general circle even when it is not first", () => {
    const circles = [
      circle("design", "public"),
      circle(GENERAL_CIRCLE_SLUG, "private"),
      circle("sales", "public"),
    ];

    expect(resolveLandingCircle(circles)?.slug).toBe(GENERAL_CIRCLE_SLUG);
  });

  it("falls back to the first public circle when there is no general circle", () => {
    const circles = [
      circle("secrets", "private"),
      circle("design", "public"),
      circle("sales", "public"),
    ];

    expect(resolveLandingCircle(circles)?.slug).toBe("design");
  });

  it("ignores private and connect circles when falling back", () => {
    const circles = [circle("secrets", "private"), circle("partners", "connect")];

    expect(resolveLandingCircle(circles)).toBeUndefined();
  });

  it("returns undefined for an empty circle list", () => {
    expect(resolveLandingCircle([])).toBeUndefined();
  });
});

describe("circleLandingPath", () => {
  it("builds a circle path from the slug", () => {
    expect(circleLandingPath(circle("design", "public"))).toBe("/circles/design");
  });

  it("lands home when there is no circle", () => {
    expect(circleLandingPath(resolveLandingCircle([]))).toBe(HOME_LANDING_PATH);
    expect(HOME_LANDING_PATH).toBe("/");
  });
});

describe("useCircleLanding", () => {
  it("lands home while the Zero view is being torn down", () => {
    const cleanup = $effect.root(() => {
      const landing = useCircleLanding();

      expect(landing.circle).toBeUndefined();
      expect(landing.path).toBe(HOME_LANDING_PATH);
    });

    cleanup();
  });
});
