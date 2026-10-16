import { cleanup, fireEvent, render, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ACME,
  CONFIG_ISSUES,
  LAUNCHPAD_RECONSENT,
  LAUNCHPAD_REQUEST,
  REF_CONFIG,
} from "./consentFixtures";
import InstallConsentScreen from "./InstallConsentScreen.svelte";
import ReconsentScreen from "./ReconsentScreen.svelte";

afterEach(cleanup);

const handlers = () => ({
  onapprove: vi.fn(),
  ondecline: vi.fn(),
  onkindchange: vi.fn(),
  onswitchworkspace: vi.fn(),
  onretry: vi.fn(),
});

describe("InstallConsentScreen", () => {
  it("blocks approval until required settings are filled, then sends typed config", async () => {
    const callbacks = handlers();
    const view = render(InstallConsentScreen, {
      view: { _tag: "ready", request: LAUNCHPAD_REQUEST },
      workspace: ACME,
      workspaces: [ACME],
      ...callbacks,
    });
    const install = view.getByRole("button", { name: "Install Launchpad" });

    await fireEvent.click(install);
    await tick();

    expect(callbacks.onapprove).not.toHaveBeenCalled();
    expect(view.getByLabelText("Vercel team").getAttribute("aria-invalid")).toBe("true");
    expect(view.getByLabelText("Webhook secret").getAttribute("aria-invalid")).toBe("true");

    await fireEvent.input(view.getByLabelText("Vercel team"), { target: { value: " northwind " } });
    await fireEvent.input(view.getByLabelText("Webhook secret"), {
      target: { value: "whsec_test" },
    });
    await fireEvent.input(view.getByLabelText("Preview limit"), { target: { value: "8" } });
    await fireEvent.click(install);

    expect(callbacks.onapprove).toHaveBeenCalledWith({
      team: "northwind",
      environment: "preview",
      maxPreviews: 8,
      notifyOnFailure: true,
      webhookSecret: "whsec_test",
    });
  });

  it("masks a secret behind a $ref and sends it with the other settings", async () => {
    const callbacks = handlers();
    const view = render(InstallConsentScreen, {
      view: { _tag: "ready", request: { ...LAUNCHPAD_REQUEST, installConfig: REF_CONFIG } },
      workspace: ACME,
      workspaces: [ACME],
      ...callbacks,
    });

    expect(view.getByLabelText("Deploy token").getAttribute("type")).toBe("password");

    await fireEvent.input(view.getByLabelText("Vercel team"), { target: { value: "northwind" } });
    await fireEvent.input(view.getByLabelText("Deploy token"), { target: { value: "tok_1" } });
    await fireEvent.click(view.getByRole("button", { name: "Install Launchpad" }));

    expect(callbacks.onapprove).toHaveBeenCalledWith({ team: "northwind", deployToken: "tok_1" });
  });

  it("maps server config issues to fields and the form", () => {
    const view = render(InstallConsentScreen, {
      view: { _tag: "ready", request: LAUNCHPAD_REQUEST },
      workspace: ACME,
      workspaces: [ACME],
      serverIssues: CONFIG_ISSUES,
      ...handlers(),
    });

    expect(view.getByLabelText("Vercel team").getAttribute("aria-invalid")).toBe("true");
    expect(
      view.getByRole("textbox", {
        name: "Preview limit",
        description: "How many previews to keep for each conversation. Enter a whole number.",
      }),
    ).toBeTruthy();
    expect(view.getByRole("alert").textContent).toContain(
      "These settings are too long. Shorten some values and try again.",
    );
  });

  it("asks members to find an admin and only offers going back", async () => {
    const callbacks = handlers();
    const view = render(InstallConsentScreen, {
      view: { _tag: "ready", request: { ...LAUNCHPAD_REQUEST, canApprove: false } },
      workspace: ACME,
      workspaces: [ACME],
      ...callbacks,
    });

    expect(view.getByText("Ask an admin to install Launchpad")).toBeTruthy();
    expect(view.queryByRole("button", { name: "Install Launchpad" })).toBeNull();
    expect(view.queryByLabelText("Vercel team")).toBeNull();

    await fireEvent.click(view.getByRole("button", { name: "Go back to https://launchpad.dev" }));

    expect(callbacks.ondecline).toHaveBeenCalledOnce();
  });

  it("names actions by title and keeps the raw name beside it when it says more", () => {
    const view = render(InstallConsentScreen, {
      view: { _tag: "ready", request: LAUNCHPAD_REQUEST },
      workspace: ACME,
      workspaces: [ACME],
      ...handlers(),
    });

    const actions = within(view.getByRole("region", { name: "Block actions" }));

    expect(actions.getByText("Preview delete")).toBeTruthy();
    expect(actions.getByText("preview.delete").tagName).toBe("CODE");
    expect(actions.getByText("Delete the preview deployment and free its URL.")).toBeTruthy();
    expect(actions.getByText("Redeploy")).toBeTruthy();
    expect(actions.queryByText("redeploy")).toBeNull();
  });

  it("never offers a way back to the app for an invalid link", () => {
    const view = render(InstallConsentScreen, {
      view: { _tag: "invalid", problem: "redirect-uri-mismatch" },
      workspace: ACME,
      workspaces: [ACME],
      ...handlers(),
    });

    expect(view.getByRole("heading", { name: "This install link doesn't work" })).toBeTruthy();
    expect(view.queryByRole("button", { name: /Go back to/ })).toBeNull();
  });
});

describe("ReconsentScreen", () => {
  it("shows the access diff and asks only for new required settings", async () => {
    const callbacks = handlers();
    const view = render(ReconsentScreen, {
      view: { _tag: "ready", request: LAUNCHPAD_RECONSENT },
      workspace: ACME,
      workspaces: [ACME],
      ...callbacks,
    });

    expect(view.getByRole("heading", { name: "New in version 8" })).toBeTruthy();
    expect(view.queryByLabelText("Vercel team")).toBeNull();

    await fireEvent.input(view.getByLabelText("GitHub organisation"), {
      target: { value: "northwind" },
    });
    await fireEvent.click(view.getByRole("button", { name: "Approve new access" }));

    expect(callbacks.onapprove).toHaveBeenCalledWith({ githubOrg: "northwind" });
  });
});
