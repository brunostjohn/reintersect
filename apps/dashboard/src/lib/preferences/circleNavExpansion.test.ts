import { describe, expect, it } from "vitest";
import {
  CIRCLE_NAV_EXPANSION_START,
  type CircleNavExpansion,
  followCircleNav,
  isCircleNavOpen,
  toggleCircleNav,
} from "$lib/preferences/circleNavExpansion";

const CIRCLES = ["product", "design", "launch", "random"];

const visit = (state: CircleNavExpansion, place: string | undefined) =>
  CIRCLES.reduce(
    (next, teamId) => followCircleNav(next, { teamId, headedTo: teamId === place }),
    state,
  );

const visitInReverse = (state: CircleNavExpansion, place: string | undefined) =>
  CIRCLES.toReversed().reduce(
    (next, teamId) => followCircleNav(next, { teamId, headedTo: teamId === place }),
    state,
  );

const openCircles = (state: CircleNavExpansion) =>
  CIRCLES.filter((teamId) =>
    isCircleNavOpen(state, { teamId, headedTo: teamId === state.current }),
  );

const chevron = (state: CircleNavExpansion, teamId: string, open: boolean) =>
  toggleCircleNav(state, { teamId, open });

describe("auto", () => {
  it("opens only the circle you are in", () => {
    expect(openCircles(visit(CIRCLE_NAV_EXPANSION_START, "product"))).toEqual(["product"]);
  });

  it("closes the circle you leave as the next one opens, whatever order rows report in", () => {
    const inProduct = visit(CIRCLE_NAV_EXPANSION_START, "product");
    const reversed = visitInReverse(inProduct, "design");

    expect(openCircles(visit(inProduct, "design"))).toEqual(["design"]);
    expect(openCircles(reversed)).toEqual(["design"]);
    expect(reversed.current).toBe("design");
  });

  it("closes everything when you leave circles for another page", () => {
    const inProduct = visit(CIRCLE_NAV_EXPANSION_START, "product");

    expect(openCircles(visit(inProduct, undefined))).toEqual([]);
  });

  it("opens the circle you are headed to before the rows have reported the move", () => {
    const inProduct = visit(CIRCLE_NAV_EXPANSION_START, "product");

    expect(isCircleNavOpen(inProduct, { teamId: "design", headedTo: true })).toBe(true);
    expect(isCircleNavOpen(inProduct, { teamId: "product", headedTo: false })).toBe(false);
  });

  it("never holds a circle you only clicked into", () => {
    const passedThrough = visit(visit(CIRCLE_NAV_EXPANSION_START, "design"), "product");

    expect(openCircles(passedThrough)).toEqual(["product"]);
  });
});

describe("hold", () => {
  it("keeps a circle opened with the chevron open while you browse elsewhere", () => {
    const held = chevron(visit(CIRCLE_NAV_EXPANSION_START, "product"), "launch", true);

    expect(openCircles(held)).toEqual(["product", "launch"]);
    expect(openCircles(visit(held, "design"))).toEqual(["design", "launch"]);
    expect(openCircles(visit(visit(held, "design"), undefined))).toEqual(["launch"]);
  });

  it("uses the hold up once you visit the held circle and leave it", () => {
    const held = chevron(visit(CIRCLE_NAV_EXPANSION_START, "product"), "launch", true);
    const visiting = visit(held, "launch");

    expect(openCircles(visiting)).toEqual(["launch"]);
    expect(openCircles(visit(visiting, "design"))).toEqual(["design"]);
    expect(openCircles(visit(visit(visiting, "design"), "launch"))).toEqual(["launch"]);
  });

  it("keeps a hold through moves between the held circle's own views", () => {
    const held = chevron(visit(CIRCLE_NAV_EXPANSION_START, "product"), "launch", true);
    const visiting = visit(held, "launch");

    expect(visit(visiting, "launch")).toBe(visiting);
  });

  it("closes a held circle as soon as you leave it, before the rows have reported the move", () => {
    const visiting = visit(
      chevron(visit(CIRCLE_NAV_EXPANSION_START, "product"), "launch", true),
      "launch",
    );

    expect(isCircleNavOpen(visiting, { teamId: "launch", headedTo: false })).toBe(false);
  });

  it("lets holds on several circles stand together", () => {
    const inProduct = visit(CIRCLE_NAV_EXPANSION_START, "product");
    const held = chevron(chevron(inProduct, "launch", true), "random", true);

    expect(openCircles(visit(held, "design"))).toEqual(["design", "launch", "random"]);
  });

  it("releases a hold when the chevron collapses the held circle", () => {
    const held = chevron(visit(CIRCLE_NAV_EXPANSION_START, "product"), "launch", true);
    const released = chevron(held, "launch", false);

    expect(openCircles(released)).toEqual(["product"]);
    expect(openCircles(visit(released, "design"))).toEqual(["design"]);
  });
});

describe("close", () => {
  it("keeps the current circle shut while you stay on it", () => {
    const shut = chevron(visit(CIRCLE_NAV_EXPANSION_START, "product"), "product", false);

    expect(openCircles(shut)).toEqual([]);
    expect(openCircles(visit(shut, "product"))).toEqual([]);
  });

  it("opens the current circle again on the next visit", () => {
    const shut = chevron(visit(CIRCLE_NAV_EXPANSION_START, "product"), "product", false);

    expect(openCircles(visit(visit(shut, "design"), "product"))).toEqual(["product"]);
  });

  it("does not hold the current circle when the chevron reopens it", () => {
    const shut = chevron(visit(CIRCLE_NAV_EXPANSION_START, "product"), "product", false);
    const reopened = chevron(shut, "product", true);

    expect(openCircles(reopened)).toEqual(["product"]);
    expect(openCircles(visit(reopened, "design"))).toEqual(["design"]);
  });

  it("releases the hold of a held circle you collapse while you are in it", () => {
    const visiting = visit(
      chevron(visit(CIRCLE_NAV_EXPANSION_START, "product"), "launch", true),
      "launch",
    );
    const shut = chevron(visiting, "launch", false);

    expect(openCircles(shut)).toEqual([]);
    expect(openCircles(visit(shut, "design"))).toEqual(["design"]);
  });
});

describe("no persistence", () => {
  it("starts with nothing held, so only the current circle opens", () => {
    expect(CIRCLE_NAV_EXPANSION_START.current).toBeUndefined();
    expect(openCircles(visit(CIRCLE_NAV_EXPANSION_START, "design"))).toEqual(["design"]);
  });
});
