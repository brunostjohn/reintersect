import { describe, expect, it } from "vitest";
import { AGENT_NOUN_FORMS } from "$lib/preferences/agentNoun.svelte";
import {
  deriveSetupItems,
  INVITES_PENDING_NOTE,
  itemsForPart,
  labelSegments,
  SETUP_PARTS,
  type SetupSignals,
} from "./items";

const baseSignals = (overrides: Partial<SetupSignals> = {}): SetupSignals => ({
  flow: "owner",
  hasProvider: false,
  memberCount: 1,
  pendingInvites: 0,
  githubActive: false,
  linearActive: false,
  connectionCount: 0,
  saidHiInGeneral: false,
  ownDecisions: 0,
  domainClaimed: false,
  usesPublicEmailDomain: false,
  generalCircle: null,
  landingPath: "/circles/general",
  skipped: [],
  agentNoun: AGENT_NOUN_FORMS.agent,
  ...overrides,
});

const idsOf = (signals: SetupSignals) => deriveSetupItems(signals).map(({ id }) => id);

const partIdsOf = (signals: SetupSignals, part: (typeof SETUP_PARTS)[number]) =>
  itemsForPart(deriveSetupItems(signals), part).map(({ id }) => id);

const openIdsOf = (signals: SetupSignals) =>
  deriveSetupItems(signals)
    .filter(({ done }) => !done)
    .map(({ id }) => id);

const firstPostOf = (signals: SetupSignals) =>
  deriveSetupItems(signals).filter(({ id }) => id === "first-post")[0];

const inviteOf = (signals: SetupSignals) =>
  deriveSetupItems(signals).filter(({ id }) => id === "invite")[0];

const hrefOf = (signals: SetupSignals, id: string) =>
  deriveSetupItems(signals).filter((item) => item.id === id)[0].href;

describe("deriveSetupItems", () => {
  it("lists every owner step in order while nothing is set up", () => {
    expect(idsOf(baseSignals())).toEqual([
      "plan",
      "invite",
      "integrations",
      "connectors",
      "first-post",
      "decision",
      "domain",
    ]);
    expect(openIdsOf(baseSignals())).toHaveLength(7);
  });

  it("sends each owner step to its own destination", () => {
    expect(deriveSetupItems(baseSignals()).map(({ id, href }) => [id, href])).toEqual([
      ["plan", "/onboarding/plan"],
      ["invite", "/onboarding/team"],
      ["integrations", "/onboarding/tools"],
      ["connectors", "/onboarding/tools#connectors"],
      ["first-post", "/circles/general"],
      ["decision", "/circles/general"],
      ["domain", "/onboarding/domain"],
    ]);
  });

  it("moves the decision step to the landing path and keeps Say hi in General", () => {
    const signals = baseSignals({ landingPath: "/circles/design" });

    expect(hrefOf(signals, "first-post")).toBe("/circles/general");
    expect(hrefOf(signals, "decision")).toBe("/circles/design");
  });

  it("uses a landing path of the workspace root as it stands", () => {
    const signals = baseSignals({ landingPath: "/" });

    expect(hrefOf(signals, "first-post")).toBe("/circles/general");
    expect(hrefOf(signals, "decision")).toBe("/");
  });

  it("asks only the Say hi step to land on a focused composer", () => {
    const composerSteps = deriveSetupItems(baseSignals())
      .filter(({ focusesComposer }) => focusesComposer === true)
      .map(({ id }) => id);

    expect(composerSteps).toEqual(["first-post"]);
  });

  it("files every step under one of the three parts", () => {
    const items = [
      ...deriveSetupItems(baseSignals()),
      ...deriveSetupItems(baseSignals({ flow: "joiner" })),
    ];

    for (const { part } of items) {
      expect(SETUP_PARTS).toContain(part);
    }
  });

  it("splits the owner list into talk, decide and act", () => {
    const signals = baseSignals();

    expect(partIdsOf(signals, "talk")).toEqual(["invite", "domain"]);
    expect(partIdsOf(signals, "decide")).toEqual(["first-post", "decision"]);
    expect(partIdsOf(signals, "act")).toEqual(["plan", "integrations", "connectors"]);
  });

  it("explains every step in one short line for every agent noun", () => {
    const items = Object.values(AGENT_NOUN_FORMS).flatMap((agentNoun) => [
      ...deriveSetupItems(baseSignals({ agentNoun })),
      ...deriveSetupItems(baseSignals({ agentNoun, flow: "joiner" })),
    ]);

    for (const { hint } of items) {
      expect(hint.length).toBeGreaterThan(0);
      expect(hint.length).toBeLessThan(60);
    }
  });

  it("names the reader's agents in the plan and connector hints", () => {
    const hintsFor = (agentNoun: SetupSignals["agentNoun"]) =>
      new Map(deriveSetupItems(baseSignals({ agentNoun })).map(({ id, hint }) => [id, hint]));

    expect(hintsFor(AGENT_NOUN_FORMS.agent).get("plan")).toBe(
      "Your own Claude or ChatGPT plan powers your agents",
    );
    expect(hintsFor(AGENT_NOUN_FORMS.clanker).get("plan")).toBe(
      "Your own Claude or ChatGPT plan powers your clankers",
    );
    expect(hintsFor(AGENT_NOUN_FORMS.meeseeks).get("connectors")).toBe(
      "Notion, Drive, Figma and more for your meeseeks",
    );
  });

  it("marks owner steps done from their own signal", () => {
    const signals = baseSignals({
      hasProvider: true,
      memberCount: 2,
      githubActive: true,
      linearActive: true,
      connectionCount: 3,
      saidHiInGeneral: true,
      ownDecisions: 1,
    });

    expect(openIdsOf(signals)).toEqual(["domain"]);
  });

  it("counts either integration as the integrations step", () => {
    expect(openIdsOf(baseSignals({ githubActive: true }))).not.toContain("integrations");
    expect(openIdsOf(baseSignals({ linearActive: true }))).not.toContain("integrations");
    expect(openIdsOf(baseSignals({ githubActive: true, linearActive: true }))).not.toContain(
      "integrations",
    );
    expect(openIdsOf(baseSignals())).toContain("integrations");
  });

  it("marks connectors done from the first connection", () => {
    expect(openIdsOf(baseSignals())).toContain("connectors");
    expect(openIdsOf(baseSignals({ connectionCount: 1 }))).not.toContain("connectors");
  });

  it("marks the decision step done from the first resolved decision", () => {
    expect(openIdsOf(baseSignals())).toContain("decision");
    expect(openIdsOf(baseSignals({ ownDecisions: 1 }))).not.toContain("decision");
    expect(openIdsOf(baseSignals({ flow: "joiner" }))).toContain("decision");
    expect(openIdsOf(baseSignals({ flow: "joiner", ownDecisions: 1 }))).not.toContain("decision");
  });

  it("keeps the claimed domain step on the list as a done step", () => {
    const signals = baseSignals({ domainClaimed: true });

    expect(idsOf(signals)).toContain("domain");
    expect(openIdsOf(signals)).not.toContain("domain");
  });

  it("drops the domain step for a public email domain", () => {
    expect(idsOf(baseSignals({ usesPublicEmailDomain: true }))).toEqual([
      "plan",
      "invite",
      "integrations",
      "connectors",
      "first-post",
      "decision",
    ]);
  });

  it("ticks Say hi once the member has said something in General, in either flow", () => {
    expect(openIdsOf(baseSignals({ saidHiInGeneral: true }))).not.toContain("first-post");
    expect(openIdsOf(baseSignals({ flow: "joiner", saidHiInGeneral: true }))).not.toContain(
      "first-post",
    );
    expect(openIdsOf(baseSignals())).toContain("first-post");
  });

  it("keeps the joiner list to the plan, connectors, a first post and a decision", () => {
    expect(idsOf(baseSignals({ flow: "joiner" }))).toEqual([
      "plan",
      "connectors",
      "first-post",
      "decision",
    ]);
  });

  it("removes exactly the skipped steps and keeps the rest in order", () => {
    expect(idsOf(baseSignals({ skipped: ["invite", "domain"] }))).toEqual([
      "plan",
      "integrations",
      "connectors",
      "first-post",
      "decision",
    ]);
  });

  it("keeps a skipped step off the list once its signal is done", () => {
    const signals = baseSignals({ connectionCount: 3, skipped: ["connectors"] });

    expect(idsOf(signals)).not.toContain("connectors");
  });

  it("names General and carries its emoji in the Say hi step", () => {
    const item = firstPostOf(baseSignals({ generalCircle: { emoji: "💬", name: "General" } }));

    expect(item.label).toBe("Say hi in General");
    expect(item.circle).toEqual({ emoji: "💬", name: "General" });
  });

  it("falls back to General with no emoji until the circle lands", () => {
    const item = firstPostOf(baseSignals());

    expect(item.label).toBe("Say hi in General");
    expect(item).not.toHaveProperty("circle");
  });

  it("follows a renamed General circle", () => {
    const item = firstPostOf(baseSignals({ generalCircle: { emoji: "🛠", name: "Workshop" } }));

    expect(item.label).toBe("Say hi in Workshop");
  });
});

describe("labelSegments", () => {
  it("splits the circle name off so the emoji can sit right before it", () => {
    const item = firstPostOf(baseSignals({ generalCircle: { emoji: "💬", name: "General" } }));

    expect(labelSegments(item)).toEqual({
      before: "Say hi in ",
      emoji: "💬",
      name: "General",
    });
  });

  it("keeps a plain label whole", () => {
    expect(labelSegments(firstPostOf(baseSignals()))).toEqual({
      before: "Say hi in General",
    });
  });
});

describe("invite step", () => {
  it("counts a pending invite as done and says the invites are waiting", () => {
    const item = inviteOf(baseSignals({ pendingInvites: 1 }));

    expect(item.done).toBe(true);
    expect(item.note).toBe(INVITES_PENDING_NOTE);
  });

  it("drops the note once someone has joined", () => {
    const item = inviteOf(baseSignals({ memberCount: 2 }));

    expect(item.done).toBe(true);
    expect(item).not.toHaveProperty("note");
  });

  it("drops the note when invites landed and the team grew", () => {
    expect(inviteOf(baseSignals({ memberCount: 3, pendingInvites: 2 }))).not.toHaveProperty("note");
  });

  it("stays open with its own hint while nothing has been sent", () => {
    const item = inviteOf(baseSignals());

    expect(item.done).toBe(false);
    expect(item.hint).toBe("Bring the people you work with");
    expect(item).not.toHaveProperty("note");
  });
});
