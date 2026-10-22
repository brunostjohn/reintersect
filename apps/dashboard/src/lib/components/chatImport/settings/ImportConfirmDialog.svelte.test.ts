import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ImportConfirmDialog from "./ImportConfirmDialog.svelte";

const renderDialog = (onConfirm = vi.fn()) => {
  render(ImportConfirmDialog, {
    props: {
      open: true,
      title: "Cancel your Slack import?",
      description: "Everything brought in so far stays.",
      keepLabel: "Keep importing",
      confirmLabel: "Cancel import",
      onConfirm,
    },
  });

  return onConfirm;
};

afterEach(cleanup);

describe("ImportConfirmDialog", () => {
  it("closes once the action is confirmed", async () => {
    const onConfirm = renderDialog();

    await fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel import" }),
    );

    expect(onConfirm).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("closes without confirming when kept", async () => {
    const onConfirm = renderDialog();

    await fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Keep importing" }),
    );

    expect(onConfirm).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });
});
