<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import PromiseChipsPlayground from "./PromiseChipsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Promise chips",
    component: PromiseChipsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const chipOf = (canvasElement: HTMLElement, id: string) =>
    canvasElement.querySelector<HTMLElement>(`[data-chat-promise="${id}"]`);

  const shownChip = (canvasElement: HTMLElement, id: string) =>
    waitFor(() => {
      const found = chipOf(canvasElement, id);
      if (found === null) throw new Error("No chip yet");

      return found;
    }, SETTLE);

  const readsEachState = async ({ canvasElement }: PlayContext) => {
    await shownChip(canvasElement, "own-day");

    expect(chipOf(canvasElement, "own-overdue")?.dataset.promiseState).toBe("overdue");
    expect(chipOf(canvasElement, "own-done")?.textContent).toContain("Done");
    expect(chipOf(canvasElement, "their-open")?.textContent).toContain("Alex promised");
    expect(chipOf(canvasElement, "machine-done")?.textContent).toContain(
      "Reintersect marked this done",
    );
    expect(chipOf(canvasElement, "machine-removed")?.textContent).toContain(
      "Reintersect removed this",
    );
    expect(chipOf(canvasElement, "machine-bystander")?.querySelector("[data-promise-undo]")).toBe(
      null,
    );
    expect(chipOf(canvasElement, "moved-their")?.dataset.promiseMoved).toBe("");
  };

  const ownerMarksItDone = async ({ canvasElement }: PlayContext) => {
    const chip = await shownChip(canvasElement, "own-day");

    await userEvent.click(chip);

    const done = await waitFor(() => {
      const item = document.querySelector<HTMLElement>('[role="menuitem"]');
      if (item === null) throw new Error("No menu yet");

      return item;
    }, SETTLE);

    await userEvent.click(done);
    await waitFor(
      () => expect(chipOf(canvasElement, "own-day")?.dataset.promiseState).toBe("done"),
      SETTLE,
    );
  };

  const undoReopensIt = async ({ canvasElement }: PlayContext) => {
    const chip = await shownChip(canvasElement, "machine-done");

    await userEvent.click(within(chip).getByRole("button", { name: /^Undo/ }));
    await waitFor(
      () => expect(chipOf(canvasElement, "machine-done")?.dataset.promiseState).toBe("open"),
      SETTLE,
    );
    expect(chipOf(canvasElement, "machine-done")?.textContent).toContain("Alex, due tomorrow");
  };

  const opensTheWhy = async ({ canvasElement }: PlayContext) => {
    const chip = await shownChip(canvasElement, "machine-removed");

    await userEvent.hover(within(chip).getByRole("button", { name: /removed this/ }));

    const card = await within(canvasElement.ownerDocument.body).findByRole(
      "dialog",
      { name: "Why Reintersect changed this promise" },
      { timeout: 3000 },
    );

    expect(card.textContent).toContain("It depended on something that didn't happen.");
    await waitFor(() => expect(card.textContent).toContain("Final count is twenty four"));
  };

  const ownerSeesTheMoveInTheMenu = async ({ canvasElement }: PlayContext) => {
    const chip = await shownChip(canvasElement, "moved-own");

    await userEvent.click(chip);
    await waitFor(
      () =>
        expect(document.querySelector("[data-promise-moved-note]")?.textContent).toContain(
          "Reintersect moved this from",
        ),
      SETTLE,
    );
  };

  const marksGuessedVoices = async ({ canvasElement }: PlayContext) => {
    const own = await shownChip(canvasElement, "probable-own-day");

    expect(own.dataset.promiseProbable).toBe("");
    expect(own.textContent).toContain("Probably you, due");
    expect(chipOf(canvasElement, "probable-own-open")?.textContent).toContain(
      "You probably promised",
    );
    expect(chipOf(canvasElement, "probable-their-tomorrow")?.textContent).toContain(
      "Probably Alex, due tomorrow",
    );
    expect(chipOf(canvasElement, "probable-their-open")?.textContent).toContain(
      "Alex probably promised",
    );
  };
</script>

<Story name="Every state, dark" args={{ theme: "dark" }} play={readsEachState} />

<Story name="Every state, light" args={{ theme: "light" }} />

<Story name="The owner marks one done" args={{ theme: "dark" }} play={ownerMarksItDone} />

<Story name="Undo reopens what Reintersect closed" args={{ theme: "dark" }} play={undoReopensIt} />

<Story name="Why Reintersect removed one" args={{ theme: "dark" }} play={opensTheWhy} />

<Story
  name="The owner sees the move in the menu"
  args={{ theme: "dark" }}
  play={ownerSeesTheMoveInTheMenu}
/>

<Story
  name="From a guessed voice, dark"
  args={{ probable: true, theme: "dark" }}
  play={marksGuessedVoices}
/>

<Story name="From a guessed voice, light" args={{ probable: true, theme: "light" }} />

<Story
  name="From a guessed voice, phone"
  args={{ probable: true, theme: "dark" }}
  globals={PHONE}
/>

<Story name="Narrow container" args={{ theme: "dark", width: "narrow" }} />

<Story name="Phone" args={{ theme: "dark" }} globals={PHONE} />
