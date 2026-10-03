import { cleanup, fireEvent, screen } from "@testing-library/svelte";
import { toast } from "svelte-sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ENGINEERING,
  mountWorkbench,
  option,
  rowOf,
  stubRowViewport,
  toastText,
} from "./workbenchTestHarness";

vi.mock("$app/state", () => ({
  page: { url: new URL("https://app.reintersect.com/onboarding/slack?step=circles") },
}));

const leaveDeploysInSlack = async () => {
  await fireEvent.click(screen.getByRole("button", { name: "Options for #deploys" }));
  await fireEvent.click(await screen.findByRole("menuitem", { name: "Leave in Slack" }));
};

stubRowViewport();

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CirclesWorkbench undo toast", () => {
  it("replaces the toast when a circle is left out, so Undo undoes that", async () => {
    const { draft } = mountWorkbench({ initial: { view: ENGINEERING } });

    await leaveDeploysInSlack();
    await vi.waitFor(() => expect(toastText()).toBe("#deploys stays in Slack."));

    await fireEvent.click(screen.getByRole("button", { name: "Don't create" }));

    await vi.waitFor(() => expect(toastText()).toBe("Engineering won't be created."));
    expect(document.querySelectorAll("[data-sonner-toast]")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toBe("Engineering won't be created.");
    expect(draft.overview.createCount).toBe(2);

    await fireEvent.click(screen.getByRole("button", { name: "Undo" }));

    expect(draft.overview.createCount).toBe(3);
    expect(draft.overview.summary.leftInSlackByReason.user).toBe(2);
    expect(screen.getByRole("status").textContent).toBe("Undone.");
  });

  it("keeps focus in the workbench after Undo", async () => {
    mountWorkbench({ initial: { view: ENGINEERING } });

    await leaveDeploysInSlack();

    const undo = await screen.findByRole("button", { name: "Undo" });

    undo.focus();
    await fireEvent.click(undo);

    await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Undo" })).toBeNull());
    expect(document.activeElement).not.toBe(document.body);
    expect(screen.getByRole("checkbox", { name: "Select #deploys" })).not.toBeNull();
  });

  it("gives Create it its own toast and undo", async () => {
    const { draft } = mountWorkbench({ initial: { view: ENGINEERING } });

    await fireEvent.click(screen.getByRole("button", { name: "Don't create" }));
    await fireEvent.click(screen.getByRole("button", { name: "Create it" }));

    await vi.waitFor(() => expect(toastText()).toBe("Engineering will be created."));
    expect(draft.overview.createCount).toBe(3);

    await fireEvent.click(screen.getByRole("button", { name: "Undo" }));

    expect(draft.overview.createCount).toBe(2);
    expect(screen.getByRole("button", { name: "Create it" })).not.toBeNull();
  });

  it("keeps the toast up for ten seconds", async () => {
    mountWorkbench({ initial: { view: ENGINEERING } });

    await leaveDeploysInSlack();

    expect(toast.getActiveToasts()).toMatchObject([
      { title: "#deploys stays in Slack.", duration: 10_000 },
    ]);
  });

  it("takes the toast down with the workbench", async () => {
    const dismiss = vi.spyOn(toast, "dismiss");
    const { unmount } = mountWorkbench({ initial: { view: ENGINEERING } });

    await leaveDeploysInSlack();

    const [shown] = toast.getActiveToasts();

    expect(dismiss).not.toHaveBeenCalled();
    unmount();

    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledWith(shown?.id);
    expect(toast.getActiveToasts()).toEqual([]);
  });

  it("undoes a reset straight after, as the dialog promises", async () => {
    const { draft } = mountWorkbench({ initial: { view: { kind: "review" } } });

    await fireEvent.click(rowOf("#legal").getByRole("button", { name: "Looks right" }));
    await fireEvent.click(option(/Engineering/));
    await leaveDeploysInSlack();
    await fireEvent.click(screen.getByRole("button", { name: "More options" }));
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Reset to proposal" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Reset to the proposal?" });

    expect(dialog.textContent).toContain("You can undo this.");
    await fireEvent.click(screen.getByRole("button", { name: "Reset" }));

    await vi.waitFor(() => expect(toastText()).toBe("Back to the proposal."));
    expect(draft.review.worthALook.total).toBe(1);
    expect(draft.overview.summary.leftInSlackByReason.user).toBe(1);

    await fireEvent.click(screen.getByRole("button", { name: "Undo" }));

    expect(draft.review.worthALook.total).toBe(0);
    expect(draft.overview.summary.leftInSlackByReason.user).toBe(2);
  });
});
