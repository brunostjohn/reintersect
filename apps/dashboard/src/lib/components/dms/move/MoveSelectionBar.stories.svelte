<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor } from "storybook/test";
  import MoveSelectionBarPlayground from "./MoveSelectionBarPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Move/Selection bar",
    component: MoveSelectionBarPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const movesAndCancels = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const host = canvasElement.querySelector<HTMLElement>("[data-move-bar-story]");
    const [cancel, move] = canvasElement.querySelectorAll<HTMLElement>("[data-dm-move-bar] button");
    if (host === null || cancel === undefined || move === undefined) return;

    await userEvent.click(move);
    await userEvent.click(cancel);
    await waitFor(() => expect(host.dataset.moved).toBe("1"));
    expect(host.dataset.cancelled).toBe("1");
  };
</script>

<Story name="Three messages, dark" args={{ theme: "dark" }} play={movesAndCancels} />

<Story name="Three messages, light" args={{ theme: "light" }} />

<Story name="One message" args={{ count: 1, theme: "dark" }} />

<Story name="At the limit" args={{ count: 50, capped: true, theme: "dark" }} />

<Story name="Narrow container" args={{ theme: "dark", width: "narrow" }} />

<Story name="Phone" args={{ theme: "dark" }} globals={PHONE} />
