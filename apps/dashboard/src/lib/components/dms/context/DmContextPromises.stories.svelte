<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import DmContextPlayground from "./DmContextPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Context panel promises",
    component: DmContextPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const promisesSection = (canvasElement: HTMLElement) =>
    waitFor(() => {
      const section = canvasElement.querySelector<HTMLElement>(
        '[data-dm-context-section="promises"]',
      );
      if (section === null) throw new Error("No promises section yet");

      return section;
    }, SETTLE);

  const openCount = (section: HTMLElement) => section.querySelector("h3 + span")?.textContent;

  const closedRow = (section: HTMLElement) =>
    section.querySelector<HTMLElement>("[data-dm-context-promise][data-promise-state]");

  const listsOpenPromises = async ({ canvasElement }: PlayContext) => {
    const section = await promisesSection(canvasElement);

    expect(openCount(section)).toBe("4");
    expect(closedRow(section)).toBeNull();
  };

  const showsItMarkedDone = async ({ canvasElement }: PlayContext) => {
    const section = await promisesSection(canvasElement);
    const row = closedRow(section);

    expect(row?.dataset.promiseState).toBe("done");
    expect(row?.textContent).toContain("Reintersect marked this done");
    expect(row?.querySelector("[data-promise-undo]")).not.toBeNull();
    expect(openCount(section)).toBe("3");
    expect(section.querySelectorAll("[data-dm-context-promise]")).toHaveLength(4);
  };

  const showsItRemoved = async ({ canvasElement }: PlayContext) => {
    const section = await promisesSection(canvasElement);
    const row = closedRow(section);

    expect(row?.dataset.promiseState).toBe("dropped");
    expect(row?.textContent).toContain("Reintersect removed this");
    expect(openCount(section)).toBe("4");
  };

  const showsTheNewDate = async ({ canvasElement }: PlayContext) => {
    const section = await promisesSection(canvasElement);
    const line = section.querySelector('[data-dm-context-promise-line="moved"]');

    expect(line?.textContent).toContain("Due");
    expect(closedRow(section)).toBeNull();
  };

  const opensTheWhy = async ({ canvasElement }: PlayContext) => {
    const section = await promisesSection(canvasElement);

    await userEvent.hover(within(section).getByRole("button", { name: /marked this done/ }));

    const card = await within(canvasElement.ownerDocument.body).findByRole(
      "dialog",
      { name: "Why Reintersect changed this promise" },
      { timeout: 3000 },
    );

    await waitFor(() => expect(card.textContent).toContain("Signed and sent back to the venue"));
  };

  const undoReopensIt = async ({ canvasElement }: PlayContext) => {
    const section = await promisesSection(canvasElement);

    await userEvent.click(within(section).getByRole("button", { name: /^Undo/ }));
    await waitFor(() => expect(closedRow(section)).toBeNull(), SETTLE);
    expect(openCount(section)).toBe("4");
    expect(section.querySelectorAll("[data-dm-context-promise]")).toHaveLength(4);
  };

  const undoFailsAndStaysClosed = async ({ canvasElement }: PlayContext) => {
    const section = await promisesSection(canvasElement);

    await userEvent.click(within(section).getByRole("button", { name: /^Undo/ }));
    await within(canvasElement.ownerDocument.body).findByText(
      "Couldn't reopen it. Try again.",
      undefined,
      SETTLE,
    );
    expect(closedRow(section)?.dataset.promiseState).toBe("done");
  };

  const showsProbableOwners = async ({ canvasElement }: PlayContext) => {
    const section = await promisesSection(canvasElement);

    await waitFor(() =>
      expect(section.querySelectorAll("[data-dm-context-promise-probable]")).toHaveLength(2),
    );
    expect(section.textContent).toContain("Probably you");
    expect(section.textContent).toContain("Probably Alex");
    expect(section.querySelector("[data-external-promise-probable]")).not.toBeNull();
  };

  const showsNoPromises = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelector('[data-dm-context-state="ready"]')).not.toBeNull(),
      SETTLE,
    );
    expect(canvasElement.querySelector('[data-dm-context-section="promises"]')).toBeNull();
  };
</script>

<Story name="Open promises" args={{ theme: "dark" }} play={listsOpenPromises} />

<Story
  name="Marked done by Reintersect, dark"
  args={{ promiseChange: "done", theme: "dark" }}
  play={showsItMarkedDone}
/>

<Story name="Marked done by Reintersect, light" args={{ promiseChange: "done", theme: "light" }} />

<Story
  name="Why it was marked done"
  args={{ promiseChange: "done", theme: "dark" }}
  play={opensTheWhy}
/>

<Story
  name="Removed by Reintersect, dark"
  args={{ promiseChange: "removed", theme: "dark" }}
  play={showsItRemoved}
/>

<Story name="Removed by Reintersect, light" args={{ promiseChange: "removed", theme: "light" }} />

<Story
  name="Date moved by Reintersect, dark"
  args={{ promiseChange: "moved", theme: "dark" }}
  play={showsTheNewDate}
/>

<Story name="Date moved by Reintersect, light" args={{ promiseChange: "moved", theme: "light" }} />

<Story
  name="Reopened with Undo"
  args={{ promiseChange: "done", theme: "dark" }}
  play={undoReopensIt}
/>

<Story
  name="Undo fails"
  args={{ promiseChange: "done", failActions: true, theme: "dark" }}
  play={undoFailsAndStaysClosed}
/>

<Story
  name="Probably theirs, dark"
  args={{ promiseChange: "probable", theme: "dark" }}
  play={showsProbableOwners}
/>

<Story name="Probably theirs, light" args={{ promiseChange: "probable", theme: "light" }} />

<Story
  name="Phone drawer, probably theirs"
  args={{ promiseChange: "probable", theme: "dark" }}
  globals={PHONE}
/>

<Story name="Loading" args={{ panel: "loading", theme: "dark" }} />

<Story
  name="Empty, no promises"
  args={{ panel: "empty", waitingOn: "nobody", theme: "dark" }}
  play={showsNoPromises}
/>

<Story
  name="Phone drawer, marked done"
  args={{ promiseChange: "done", theme: "dark" }}
  globals={PHONE}
/>
