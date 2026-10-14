<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import DmChatPlayground from "$lib/components/dms/DmChatPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Promises Reintersect changed, in a thread",
    component: DmChatPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  interface ChipTarget {
    readonly messageId: string;
    readonly promiseId: string;
  }

  const CONTRACT: ChipTarget = { messageId: "dm-x-contract", promiseId: "promise-contract" };

  const chipOn = (canvasElement: HTMLElement, { messageId, promiseId }: ChipTarget) =>
    canvasElement.querySelector<HTMLElement>(
      `[data-chat-message="${messageId}"] [data-chat-promise="${promiseId}"]`,
    );

  const closedChip = (canvasElement: HTMLElement, target: ChipTarget) =>
    waitFor(() => {
      const chip = chipOn(canvasElement, target);
      if (chip?.dataset.promiseClosedBy !== "reintersect") throw new Error("No closed chip yet");

      return chip;
    }, SETTLE);

  const showsItMarkedDone = async ({ canvasElement }: PlayContext) => {
    const chip = await closedChip(canvasElement, CONTRACT);

    expect(chip.textContent).toContain("Reintersect marked this done");
    expect(chip.dataset.promiseState).toBe("done");
    expect(within(chip).getByRole("button", { name: /^Undo/ })).toBeVisible();
  };

  const showsItRemoved = async ({ canvasElement }: PlayContext) => {
    const chip = await closedChip(canvasElement, {
      messageId: "dm-x-minibus",
      promiseId: "promise-minibus",
    });

    expect(chip.textContent).toContain("Reintersect removed this");
    expect(chip.dataset.promiseState).toBe("dropped");
  };

  const showsTheNewDate = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () =>
        expect(
          chipOn(canvasElement, { messageId: "dm-x-redate", promiseId: "promise-confirm" })?.dataset
            .promiseMoved,
        ).toBe(""),
      SETTLE,
    );
    expect(
      chipOn(canvasElement, { messageId: "dm-x-later", promiseId: "promise-contract" })
        ?.textContent,
    ).toContain("Alex, due");
    expect(chipOn(canvasElement, CONTRACT)).toBeNull();
  };

  const opensTheWhy = async ({ canvasElement }: PlayContext) => {
    const chip = await closedChip(canvasElement, CONTRACT);
    const trigger = await within(chip).findByRole("button", { name: /marked this done/ }, SETTLE);

    await userEvent.hover(trigger);

    const card = await within(canvasElement.ownerDocument.body).findByRole(
      "dialog",
      { name: "Why Reintersect changed this promise" },
      { timeout: 3000 },
    );

    await waitFor(() => expect(card.textContent).toContain("Signed contract is in your inbox"));
    expect(card.textContent).toContain("Send the signed venue contract");
  };

  const undoReopensIt = async ({ canvasElement }: PlayContext) => {
    const chip = await closedChip(canvasElement, CONTRACT);

    await userEvent.click(within(chip).getByRole("button", { name: /^Undo/ }));
    await waitFor(
      () => expect(chipOn(canvasElement, CONTRACT)?.dataset.promiseState).toBe("open"),
      SETTLE,
    );
    expect(chipOn(canvasElement, CONTRACT)?.textContent).toContain("Alex, due");
  };

  const undoFailsAndStaysClosed = async ({ canvasElement }: PlayContext) => {
    const chip = await closedChip(canvasElement, CONTRACT);

    await userEvent.click(within(chip).getByRole("button", { name: /^Undo/ }));
    await within(canvasElement.ownerDocument.body).findByText(
      "Couldn't reopen it. Try again.",
      undefined,
      SETTLE,
    );
    expect(chipOn(canvasElement, CONTRACT)?.dataset.promiseClosedBy).toBe("reintersect");
  };

  const showsNoChips = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelector("[data-chat-message]")).not.toBeNull(),
      SETTLE,
    );
    expect(canvasElement.querySelector("[data-chat-promise]")).toBeNull();
  };
</script>

<Story name="Open, before Reintersect looks again" args={{ extras: "promises", theme: "dark" }} />

<Story
  name="Marked done by Reintersect, dark"
  args={{ recheck: "done", theme: "dark" }}
  play={showsItMarkedDone}
/>

<Story name="Marked done by Reintersect, light" args={{ recheck: "done", theme: "light" }} />

<Story name="Why it was marked done" args={{ recheck: "done", theme: "dark" }} play={opensTheWhy} />

<Story
  name="Removed by Reintersect, dark"
  args={{ recheck: "removed", theme: "dark" }}
  play={showsItRemoved}
/>

<Story name="Removed by Reintersect, light" args={{ recheck: "removed", theme: "light" }} />

<Story
  name="Removed with no line to point to"
  args={{ recheck: "removedWithoutLine", theme: "dark" }}
/>

<Story
  name="Date moved by Reintersect, dark"
  args={{ recheck: "moved", theme: "dark" }}
  play={showsTheNewDate}
/>

<Story name="Date moved by Reintersect, light" args={{ recheck: "moved", theme: "light" }} />

<Story name="Reopened with Undo" args={{ recheck: "done", theme: "dark" }} play={undoReopensIt} />

<Story
  name="Undo fails"
  args={{ recheck: "done", failActions: true, theme: "dark" }}
  play={undoFailsAndStaysClosed}
/>

<Story
  name="Loading"
  args={{ recheck: "done", extrasLoad: "loading", theme: "dark" }}
  play={showsNoChips}
/>

<Story name="Empty, no promises" args={{ theme: "dark" }} play={showsNoChips} />

<Story name="Phone, marked done" args={{ recheck: "done", theme: "dark" }} globals={PHONE} />

<Story name="Phone, removed" args={{ recheck: "removed", theme: "dark" }} globals={PHONE} />
