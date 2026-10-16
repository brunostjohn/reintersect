import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import CliApprovalView from "./CliApprovalView.svelte";
import CliCodeEntry from "./CliCodeEntry.svelte";

afterEach(cleanup);

const REQUEST = {
  userCode: "BCDF-GHJK",
  host: "brunos-macbook-pro.local",
  requestedAt: new Date(Date.now() - 3 * 60_000),
  expiresAt: new Date(Date.UTC(2026, 9, 4, 14, 32)),
  workspaceName: "Northwind Labs",
};

const CONFIRM_LABEL = "This code matches the one in my terminal";

const handlers = () => ({ onapprove: vi.fn(), ondeny: vi.fn(), onretry: vi.fn() });

describe("CliApprovalView", () => {
  it("shows the code, workspace and computer, and sends the request with each answer", async () => {
    const callbacks = handlers();
    const view = render(CliApprovalView, {
      view: { _tag: "pending", request: REQUEST },
      ...callbacks,
    });

    expect(view.getByText("BCDF-GHJK")).toBeTruthy();
    expect(view.getByText(REQUEST.host)).toBeTruthy();
    expect(view.getByText(REQUEST.workspaceName)).toBeTruthy();

    await fireEvent.click(view.getByRole("checkbox", { name: CONFIRM_LABEL }));
    await fireEvent.click(view.getByRole("button", { name: "Approve" }));
    await fireEvent.click(view.getByRole("button", { name: "Deny" }));

    expect(callbacks.onapprove).toHaveBeenCalledWith(REQUEST);
    expect(callbacks.ondeny).toHaveBeenCalledWith(REQUEST);
  });

  it("keeps Approve off until the member confirms the code matches their terminal", async () => {
    const view = render(CliApprovalView, {
      view: { _tag: "pending", request: REQUEST },
      ...handlers(),
    });
    const approve = view.getByRole("button", { name: "Approve" });

    expect(approve).toHaveProperty("disabled", true);
    expect(view.getByRole("button", { name: "Deny" })).toHaveProperty("disabled", false);

    await fireEvent.click(view.getByRole("checkbox", { name: CONFIRM_LABEL }));

    expect(approve).toHaveProperty("disabled", false);
  });

  it("shows how long ago the request started and flags the device name as unverified", () => {
    const view = render(CliApprovalView, {
      view: { _tag: "pending", request: REQUEST },
      ...handlers(),
    });

    expect(view.getByText("Device says it is")).toBeTruthy();
    expect(view.getByText("Reintersect can't verify this name.")).toBeTruthy();
    expect(view.getByText("3 minutes ago")).toBeTruthy();
  });

  it("disables both answers while one is in flight", () => {
    const view = render(CliApprovalView, {
      view: { _tag: "pending", request: REQUEST },
      pending: "approve",
      ...handlers(),
    });

    for (const button of view.getAllByRole("button")) {
      expect(button).toHaveProperty("disabled", true);
    }
  });

  it("keeps the request open and explains when the key couldn't be created", async () => {
    const view = render(CliApprovalView, {
      view: { _tag: "pending", request: REQUEST, problem: "keyUnavailable" },
      ...handlers(),
    });

    await fireEvent.click(view.getByRole("checkbox", { name: CONFIRM_LABEL }));

    expect(view.getByRole("alert").textContent).toContain("Couldn't create an API key");
    expect(view.getByRole("button", { name: "Approve" })).toHaveProperty("disabled", false);
  });

  it("moves focus to the heading once the terminal is signed in", async () => {
    const view = render(CliApprovalView, {
      view: { _tag: "pending", request: REQUEST },
      ...handlers(),
    });

    await view.rerender({ view: { _tag: "approved", request: REQUEST } });
    await tick();

    expect(document.activeElement).toBe(
      view.getByRole("heading", { name: "Your terminal is signed in" }),
    );
    expect(view.getByText(REQUEST.workspaceName)).toBeTruthy();
    expect(view.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("leaves the workspace out once the sign-in is denied", () => {
    const view = render(CliApprovalView, {
      view: { _tag: "denied", request: REQUEST },
      ...handlers(),
    });

    expect(view.getByText(REQUEST.host)).toBeTruthy();
    expect(view.queryByText(REQUEST.workspaceName)).toBeNull();
  });

  it("offers a retry when the request couldn't load", async () => {
    const callbacks = handlers();
    const view = render(CliApprovalView, { view: { _tag: "failed" }, ...callbacks });

    expect(view.getByRole("alert").textContent).toContain("Couldn't load this sign-in request");

    await fireEvent.click(view.getByRole("button", { name: "Try again" }));

    expect(callbacks.onretry).toHaveBeenCalledOnce();
  });
});

describe("CliCodeEntry", () => {
  it("asks for all 8 letters, then sends the normalized code", async () => {
    const oncode = vi.fn();
    const view = render(CliCodeEntry, { oncode });
    const input = view.getByLabelText("Code from your terminal");

    expect(document.activeElement).toBe(input);

    await fireEvent.input(input, { target: { value: "bcdf" } });
    await fireEvent.click(view.getByRole("button", { name: "Continue" }));

    expect(oncode).not.toHaveBeenCalled();
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(view.getByRole("alert").textContent).toContain("Enter all 8 letters");

    await fireEvent.input(input, { target: { value: "bcdf ghjk" } });
    await fireEvent.click(view.getByRole("button", { name: "Continue" }));

    expect(oncode).toHaveBeenCalledWith("BCDF-GHJK");
  });
});
