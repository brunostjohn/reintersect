<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerAuthor from "./ViewerAuthor.svelte";
  import ViewerPostAuthor from "./ViewerPostAuthor.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { AARON, MARA } from "./viewerStoryFixtures";

  const CREATED_AT = "2026-09-26T10:02:00.000Z";
  const APP_AUTHOR = { ...MARA, id: "actor_app", name: "Deploybot", kind: "app" as const };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Author row",
    component: ViewerAuthor,
    parameters: { layout: "fullscreen" },
  });

  const centre = (element: Element) => {
    const { top, height } = element.getBoundingClientRect();

    return top + height / 2;
  };
</script>

<Story
  asChild
  name="Every author kind on one axis"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText("Rocicorp · Slack")).toHaveLength(2);
    await expect(canvas.getByText("App")).toBeVisible();
    await expect(canvas.getByText("(edited)")).toBeVisible();
    const labels = ["Rocicorp · Slack", "App"].flatMap((text) => canvas.getAllByText(text));
    for (const label of labels) {
      const chip = label.parentElement ?? label;
      const name = chip.parentElement?.firstElementChild ?? chip;
      await expect(chip.getBoundingClientRect().height).toBe(20);
      await expect(Math.abs(centre(label) - centre(chip))).toBeLessThan(0.5);
      await expect(Math.abs(centre(chip) - centre(name))).toBeLessThan(0.5);
    }
  }}
>
  <ViewerStoryFrame>
    <div class="flex flex-col gap-4">
      <ViewerAuthor author={MARA} createdAt={CREATED_AT} />
      <ViewerAuthor author={AARON} createdAt={CREATED_AT} editedAt={CREATED_AT} />
      <ViewerAuthor author={APP_AUTHOR} createdAt={CREATED_AT} />
      <ViewerPostAuthor author={AARON} createdAt={CREATED_AT} editedAt={null} />
    </div>
  </ViewerStoryFrame>
</Story>
