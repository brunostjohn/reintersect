/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { SetupSignals } from "./setupItems";
import { m } from "@reintersect/copy/messages";
import { deriveSetupItems } from "./setupItems";

jest.mock("@reintersect/zero", () => ({
  SETUP_ITEM_SLUGS: [
    "plan",
    "invite",
    "integrations",
    "connectors",
    "first-post",
    "decision",
    "domain",
  ],
}));
jest.mock("@reintersect/zero/helpers", () => ({ GENERAL_CIRCLE_SLUG: "general" }));

const baseSignals = (overrides: Partial<SetupSignals> = {}): SetupSignals => ({
  flow: "owner",
  hasProvider: false,
  memberCount: 1,
  pendingInvites: 0,
  integrationActive: false,
  connectionCount: 0,
  saidHiInGeneral: false,
  ownDecisions: 0,
  domainClaimed: false,
  usesPublicEmailDomain: false,
  generalCircle: null,
  landingCircle: null,
  skipped: [],
  nounPlural: "agents",
  ...overrides,
});

const itemOf = (signals: SetupSignals, id: string) =>
  deriveSetupItems(signals).find((item) => item.id === id);

describe("Say hi in General", () => {
  it("stays open until the member has said something in General", () => {
    expect(itemOf(baseSignals(), "first-post")?.done).toBe(false);
    expect(itemOf(baseSignals({ saidHiInGeneral: true }), "first-post")?.done).toBe(true);
  });

  it("opens General with its composer focused, wherever the decision step lands", () => {
    const landingCircle = { emoji: "🎨", name: "Design", slug: "design" };
    const signals = baseSignals({ landingCircle });

    expect(itemOf(signals, "first-post")?.href).toEqual({
      pathname: "/circle/[slug]",
      params: { focusComposer: "1", slug: "general" },
    });
    expect(itemOf(signals, "decision")?.href).toBe("/circle/design");
  });

  it("names General with its emoji once the circle is known", () => {
    const signals = baseSignals({ generalCircle: { emoji: "👋", name: "General" } });

    expect(itemOf(signals, "first-post")?.label).toBe(
      m.sidebar_setup_first_post_label({ circleName: "👋 General" }),
    );
  });

  it("falls back to the default name when the landing circle isn't General", () => {
    const signals = baseSignals({
      landingCircle: { emoji: "🎨", name: "Design", slug: "design" },
    });

    expect(itemOf(signals, "first-post")?.label).toBe(
      m.sidebar_setup_first_post_label({ circleName: m.sidebar_setup_default_circle_name() }),
    );
  });

  it("drops the step once it has been skipped", () => {
    expect(itemOf(baseSignals({ skipped: ["first-post"] }), "first-post")).toBeUndefined();
    expect(itemOf(baseSignals({ flow: "joiner" }), "first-post")?.done).toBe(false);
  });
});
