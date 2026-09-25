import { describe, expect, it } from "vitest";
import { getSettingsNavigation } from "./settingsNavigation";

describe("settings navigation", () => {
  it("nests workspace agent settings under the Agents overview", () => {
    const navigation = getSettingsNavigation({
      isAdminOrOwner: true,
      isDesktop: false,
      pendingInvitesCount: 0,
      hasAgentsFeatureFlag: true,
      agentsLabel: "Agents",
    });
    const workspace = navigation.find(({ id }) => id === "workspace");

    expect(workspace?.subsections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "workspace-agents",
          name: "Agents",
          href: "/settings/workspace/agents",
        }),
      ]),
    );
    expect(workspace?.subsections.some(({ id }) => id === "workspace-connectors")).toBe(false);
  });

  it("keeps the workspace Agents entry visible without the agents feature flag", () => {
    const navigation = getSettingsNavigation({
      isAdminOrOwner: true,
      isDesktop: false,
      pendingInvitesCount: 0,
      hasAgentsFeatureFlag: false,
      agentsLabel: "Agents",
    });
    const workspace = navigation.find(({ id }) => id === "workspace");

    expect(workspace?.subsections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "workspace-agents",
          href: "/settings/workspace/agents",
        }),
      ]),
    );
  });

  it("keeps workspace agent settings admin-only", () => {
    const navigation = getSettingsNavigation({
      isAdminOrOwner: false,
      isDesktop: false,
      pendingInvitesCount: 0,
      hasAgentsFeatureFlag: true,
      agentsLabel: "Agents",
    });
    const workspace = navigation.find(({ id }) => id === "workspace");

    expect(workspace?.subsections.some(({ id }) => id === "workspace-agents")).toBe(false);
  });

  it("offers workspace emoji settings to every member", () => {
    const navigation = getSettingsNavigation({
      isAdminOrOwner: false,
      isDesktop: false,
      pendingInvitesCount: 0,
      agentsLabel: "Agents",
    });
    const workspace = navigation.find(({ id }) => id === "workspace");

    expect(workspace?.subsections.map(({ id }) => id)).toEqual([
      "workspace-profile",
      "workspace-emoji",
    ]);
    expect(workspace?.subsections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Emoji", href: "/settings/workspace/emoji" }),
      ]),
    );
  });
});
