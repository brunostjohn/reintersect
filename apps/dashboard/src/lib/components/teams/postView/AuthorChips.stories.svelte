<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import AuthorChipsPlayground from "./AuthorChipsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Author chips",
    component: AuthorChipsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const CHIP_LABELS = ["Rocicorp · Slack", "Sandbox", "Internal", "App", "New"];

  const centre = (element: Element) => {
    const { top, height } = element.getBoundingClientRect();

    return top + height / 2;
  };
</script>

<Story
  name="Post and reply rows"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const labels = CHIP_LABELS.flatMap((text) => canvas.getAllByText(text));
  for (const label of labels) {
    const chip = label.parentElement ?? label;
    const name = chip.parentElement?.firstElementChild ?? chip;
    await expect(chip.getBoundingClientRect().height).toBe(20);
    await expect(Math.abs(centre(label) - centre(chip))).toBeLessThan(0.5);
    await expect(Math.abs(centre(chip) - centre(name))).toBeLessThan(0.5);
  }
}}
/>

<Story name="Phone width" args={{ compact: true }} />
