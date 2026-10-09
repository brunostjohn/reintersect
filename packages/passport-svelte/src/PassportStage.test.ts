import { m } from "@reintersect/copy/messages";
import { fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  makePassportFixture,
  makePublicPassportFixture,
  PASSPORT_FIXTURES,
} from "#fixtures/passportFixtures.ts";
import { focusAnnouncement } from "#map/focusCard.ts";
import { toScene } from "#model/scene.ts";
import PassportStageHarness from "./PassportStageHarness.test.svelte";

const STAGE = vi.hoisted(() => ({
  viewport: { width: 800, height: 600 },
  focusIndex: 1,
}));

vi.mock("#render/fonts.ts", () => ({ waitForPassportFonts: () => Promise.resolve() }));

vi.mock("#render/renderer.ts", () => ({
  NO_MAP_HITS: { nodes: [], territories: [] },
  createPassportRenderer: () => ({
    draw: () => undefined,
    stats: () => ({ frameMs: 0, dpr: 1 }),
    destroy: () => undefined,
    request: () => undefined,
    viewport: () => STAGE.viewport,
    mapHits: () => ({
      nodes: [{ index: STAGE.focusIndex, x: 600, y: 300, r: 6 }],
      territories: [],
    }),
    prepareMap: () => undefined,
    prepareMapNow: () => undefined,
  }),
}));

const ANIMATION = { cancel: () => undefined, onfinish: null } as unknown as Animation;

const APP_SCENE = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));

const PUBLIC_SCENE = toScene(makePublicPassportFixture(PASSPORT_FIXTURES.thin, false));

const PUBLIC_NAME = PUBLIC_SCENE.bearer.firstName;

const focusFirstNode = async (mapLabel: string) => {
  const map = await screen.findByRole("application", { name: mapLabel });

  await fireEvent.keyDown(map, { key: "ArrowRight" });
};

describe("PassportStage focus card", () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, "animate").mockReturnValue(ANIMATION);
  });

  it("opens the focus card for a focused node in the app", async () => {
    render(PassportStageHarness, { scene: APP_SCENE, variant: "app", capture: vi.fn() });

    await focusFirstNode(m.passport_map_label());

    expect(
      await screen.findByRole("heading", { name: APP_SCENE.names[STAGE.focusIndex] }),
    ).not.toBeNull();
  });

  it("keeps the focus card closed in public and announces the node without a name", async () => {
    const { container } = render(PassportStageHarness, { scene: PUBLIC_SCENE, variant: "public" });

    await focusFirstNode(m.passport_public_map_label({ name: PUBLIC_NAME }));

    expect(
      await screen.findByText(focusAnnouncement(PUBLIC_SCENE, STAGE.focusIndex)),
    ).not.toBeNull();
    expect(container.querySelector("section")).toBeNull();
    expect(screen.queryByRole("button", { name: m.passport_focus_clear() })).toBeNull();
  });

  it("names the sharer instead of you in the public chrome and labels", async () => {
    render(PassportStageHarness, { scene: PUBLIC_SCENE, variant: "public" });

    await screen.findByRole("application", {
      name: m.passport_public_map_label({ name: PUBLIC_NAME }),
    });

    expect(
      screen.getByRole("button", { name: m.passport_public_close({ name: PUBLIC_NAME }) }),
    ).not.toBeNull();
    expect(
      screen.getByRole("img", {
        name: new RegExp(`^${PUBLIC_NAME}'s passport: everything around them`),
      }),
    ).not.toBeNull();
    expect(screen.queryByRole("button", { name: m.passport_close() })).toBeNull();
  });
});
