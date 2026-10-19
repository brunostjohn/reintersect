import { describe, expect, it } from "vitest";
import { getSettingsNavigation } from "./settingsNavigation";

describe("settings navigation", () => {
  it("hides both circle groups when there are no memberships", () => {
    const navigation = getSettingsNavigation({
      isAdminOrOwner: false,
      pendingInvitesCount: 0,
      agentsLabel: "Agents",
    });

    expect(navigation.map(({ id }) => id)).not.toContain("circles");
    expect(navigation.map(({ id }) => id)).not.toContain("external-circles");
  });

  it("nests workspace agent settings under the Agents overview", () => {
    const navigation = getSettingsNavigation({
      isAdminOrOwner: true,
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
      pendingInvitesCount: 0,
      agentsLabel: "Agents",
    });
    const workspace = navigation.find(({ id }) => id === "workspace");

    expect(workspace?.subsections.map(({ id }) => id)).toEqual([
      "workspace-emoji",
      "workspace-referrals",
    ]);
    expect(workspace?.subsections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Emoji", href: "/settings/workspace/emoji" }),
      ]),
    );
  });

  it("offers Referrals to every member, after Members for admins", () => {
    const workspaceIds = (isAdminOrOwner: boolean) =>
      getSettingsNavigation({
        isAdminOrOwner,
        pendingInvitesCount: 0,
        agentsLabel: "Agents",
      })
        .find(({ id }) => id === "workspace")
        ?.subsections.map(({ id }) => id) ?? [];
    const adminIds = workspaceIds(true);

    expect(workspaceIds(false)).toContain("workspace-referrals");
    expect(adminIds.indexOf("workspace-referrals")).toBe(adminIds.indexOf("members") + 1);
  });

  it("offers the Imports section to admins while Slack import is on", () => {
    const navigation = getSettingsNavigation({
      isAdminOrOwner: true,
      pendingInvitesCount: 0,
      hasChatImportFeatureFlag: true,
      agentsLabel: "Agents",
    });
    const workspace = navigation.find(({ id }) => id === "workspace");

    expect(workspace?.subsections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "workspace-imports",
          name: "Imports",
          href: "/settings/workspace/imports",
        }),
      ]),
    );
  });

  it("hides the Imports section without the flag or admin rights", () => {
    const withoutFlag = getSettingsNavigation({
      isAdminOrOwner: true,
      pendingInvitesCount: 0,
      agentsLabel: "Agents",
    });
    const withoutAdmin = getSettingsNavigation({
      isAdminOrOwner: false,
      pendingInvitesCount: 0,
      hasChatImportFeatureFlag: true,
      agentsLabel: "Agents",
    });
    const hasImports = (navigation: typeof withoutFlag) =>
      navigation
        .find(({ id }) => id === "workspace")
        ?.subsections.some(({ id }) => id === "workspace-imports");

    expect(hasImports(withoutFlag)).toBe(false);
    expect(hasImports(withoutAdmin)).toBe(false);
  });

  it("offers the Calls section to every member while calls are on", () => {
    const workspaceIds = (isAdminOrOwner: boolean) =>
      getSettingsNavigation({
        isAdminOrOwner,
        pendingInvitesCount: 0,
        hasCallsFeatureFlag: true,
        agentsLabel: "Agents",
      })
        .find(({ id }) => id === "workspace")
        ?.subsections.map(({ id }) => id);

    expect(workspaceIds(false)).toEqual([
      "workspace-emoji",
      "workspace-calls",
      "workspace-referrals",
    ]);
    expect(workspaceIds(true)).toEqual(expect.arrayContaining(["workspace-calls"]));
  });

  it("hides the Calls section while calls are off", () => {
    const navigation = getSettingsNavigation({
      isAdminOrOwner: true,
      pendingInvitesCount: 0,
      agentsLabel: "Agents",
    });
    const workspace = navigation.find(({ id }) => id === "workspace");

    expect(workspace?.subsections.some(({ id }) => id === "workspace-calls")).toBe(false);
  });

  it("offers personal Public links after MCP and the admin page after Integrations", () => {
    const navigation = getSettingsNavigation({
      isAdminOrOwner: true,
      pendingInvitesCount: 0,
      hasPublicLinksFeatureFlag: true,
      agentsLabel: "Agents",
    });
    const sectionIds = (groupId: string) =>
      navigation.find(({ id }) => id === groupId)?.subsections.map(({ id }) => id) ?? [];

    expect(sectionIds("personal").slice(-2)).toEqual(["mcp", "public-links"]);
    expect(sectionIds("workspace")).toEqual(
      expect.arrayContaining(["workspace-integrations", "workspace-public-links"]),
    );
    expect(sectionIds("workspace").indexOf("workspace-public-links")).toBe(
      sectionIds("workspace").indexOf("workspace-integrations") + 1,
    );
    expect(navigation.flatMap(({ subsections }) => subsections)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "public-links",
          name: "Public links",
          href: "/settings/public-links",
        }),
        expect.objectContaining({
          id: "workspace-public-links",
          name: "Public links",
          href: "/settings/workspace/public-links",
        }),
      ]),
    );
  });

  it("hides Public links without the flag and the admin page without admin rights", () => {
    const sectionIds = (options: { isAdminOrOwner: boolean; hasPublicLinksFeatureFlag: boolean }) =>
      getSettingsNavigation({
        ...options,
        pendingInvitesCount: 0,
        agentsLabel: "Agents",
      }).flatMap(({ subsections }) => subsections.map(({ id }) => id));

    const flagOff = sectionIds({ isAdminOrOwner: true, hasPublicLinksFeatureFlag: false });

    expect(flagOff).not.toContain("public-links");
    expect(flagOff).not.toContain("workspace-public-links");

    const member = sectionIds({ isAdminOrOwner: false, hasPublicLinksFeatureFlag: true });

    expect(member).toContain("public-links");
    expect(member).not.toContain("workspace-public-links");
  });

  it("shows a connected circle by the other party's logo and name instead of an emoji", () => {
    const peer = {
      id: "peer-acme",
      kind: "slack" as const,
      role: "peer" as const,
      status: "active",
      displayName: "Acme",
      avatarUrl: null,
      organizationId: null,
    };
    const connection = { state: "connected" as const, kind: "slack" as const };
    const navigation = getSettingsNavigation({
      isAdminOrOwner: false,
      pendingInvitesCount: 0,
      agentsLabel: "Agents",
      memberCircles: [
        { emoji: "🎨", name: "Design", slug: "design", visibility: "public", external: false },
        {
          emoji: "🤝",
          name: "Acme",
          slug: "ext-acme",
          visibility: "private",
          external: true,
          peer,
          connection,
        },
      ],
    });
    const circles = navigation.find(({ id }) => id === "circles")?.subsections ?? [];

    expect(circles).toEqual([
      expect.objectContaining({ id: "circle-design", name: "Design", emoji: "🎨" }),
    ]);
    const external = navigation.find(({ id }) => id === "external-circles");
    expect(external).toMatchObject({
      name: "External circles",
      subsections: [
        expect.objectContaining({ id: "circle-ext-acme", name: "Acme", peer, connection }),
      ],
    });
    expect(navigation.map(({ id }) => id)).toEqual([
      "personal",
      "workspace",
      "developer",
      "circles",
      "external-circles",
    ]);
    expect(circles[0]?.connection).toBeUndefined();
    expect(external?.subsections[0]).not.toHaveProperty("emoji");
  });

  it("keeps the emoji and the external mark on an external circle with no live connection", () => {
    const connection = { state: "external" as const };
    const navigation = getSettingsNavigation({
      isAdminOrOwner: false,
      pendingInvitesCount: 0,
      agentsLabel: "Agents",
      memberCircles: [
        {
          emoji: "🚀",
          name: "Launch partners",
          slug: "launch",
          visibility: "public",
          external: true,
          connection,
        },
      ],
    });
    const circles = navigation.find(({ id }) => id === "external-circles")?.subsections ?? [];

    expect(circles).toEqual([
      expect.objectContaining({ id: "circle-launch", emoji: "🚀", connection }),
    ]);
    expect(circles[0]).not.toHaveProperty("peer");
    expect(navigation.some(({ id }) => id === "circles")).toBe(false);
  });

  it("lists Passport under Personal right after Profile only for an eligible member", () => {
    const personalOf = (hasPassport: boolean) =>
      getSettingsNavigation({
        isAdminOrOwner: false,
        pendingInvitesCount: 0,
        hasPassport,
        agentsLabel: "Agents",
      }).find(({ id }) => id === "personal")?.subsections ?? [];

    expect(
      personalOf(true)
        .map(({ id }) => id)
        .slice(0, 2),
    ).toEqual(["profile", "passport"]);
    expect(personalOf(true)[1]).toMatchObject({ href: "/passport?from=settings" });
    expect(personalOf(false).some(({ id }) => id === "passport")).toBe(false);
  });

  it("folds invites into Members and carries the pending badge there", () => {
    const workspace = getSettingsNavigation({
      isAdminOrOwner: true,
      pendingInvitesCount: 3,
      agentsLabel: "Agents",
    }).find(({ id }) => id === "workspace");
    const ids = workspace?.subsections.map(({ id }) => id) ?? [];

    expect(ids).not.toContain("invites");
    expect(ids).not.toContain("workspace-profile");
    expect(workspace?.subsections.find(({ id }) => id === "members")).toMatchObject({
      href: "/settings/workspace/members",
      badge: 3,
    });
  });

  it("offers Notifications to every member, on the web and the desktop app", () => {
    const personal = getSettingsNavigation({
      isAdminOrOwner: false,
      pendingInvitesCount: 0,
      agentsLabel: "Agents",
    }).find(({ id }) => id === "personal");

    expect(personal?.subsections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "notifications", href: "/settings/notifications" }),
      ]),
    );
  });
});
