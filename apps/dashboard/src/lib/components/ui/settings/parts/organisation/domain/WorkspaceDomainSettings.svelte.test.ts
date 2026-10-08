import { m } from "@reintersect/copy/messages";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorkspaceDomainSettings from "./WorkspaceDomainSettings.svelte";

const { domain } = vi.hoisted(() => ({
  domain: {
    ready: true,
    isAdmin: true,
    isOwner: false,
    claimedDomain: null as string | null,
    autoJoinEnabled: false,
    workspaceName: "Design systems",
  },
}));

vi.mock("./useWorkspaceDomain.svelte", () => ({ useWorkspaceDomain: () => domain }));

afterEach(() => {
  cleanup();
  domain.isAdmin = true;
  domain.claimedDomain = null;
  domain.autoJoinEnabled = false;
});

describe("workspace domain presentation", () => {
  it("shows a compact read-only status without inviting admins to claim a domain", () => {
    render(WorkspaceDomainSettings);

    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      m.settings_workspace_domain_heading(),
    );
    expect(screen.getByText(m.settings_workspace_domain_admin_no_domain())).toBeTruthy();
    expect(
      screen.queryByText(m.settings_workspace_domain_description({ workspace: "Design systems" })),
    ).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("retains the current domain and joining policy for admins", () => {
    domain.claimedDomain = "example.com";
    domain.autoJoinEnabled = true;
    render(WorkspaceDomainSettings);

    expect(
      screen.getByText(m.settings_workspace_domain_claimed_auto_join({ domain: "example.com" })),
    ).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("does not expose domain administration to ordinary members", () => {
    domain.isAdmin = false;
    render(WorkspaceDomainSettings);

    expect(screen.queryByRole("heading")).toBeNull();
  });
});
