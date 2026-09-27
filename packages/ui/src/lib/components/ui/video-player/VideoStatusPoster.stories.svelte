<script lang="ts" module>
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import VideoStatusPoster from "./VideoStatusPoster.svelte";

  const BLURHASH = "LEHV6nWB2yk8pyo0adR*.7kCMdnj";

  const posterUrl = (width: number, height: number) =>
    `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#3f3f46"/><circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) / 5}" fill="#a1a1aa"/></svg>`,
    )}`;

  const { Story } = defineMeta({
    title: "Video/VideoStatusPoster",
    component: VideoStatusPoster,
    tags: ["autodocs"],
  });
</script>

<script lang="ts">
  let log = $state("Nothing yet");
</script>

{#snippet frame(args: ComponentProps<typeof VideoStatusPoster>, ratio = 16 / 9)}
  <div class="flex max-w-[640px] flex-col gap-3">
    <div
      class="relative mx-auto overflow-hidden rounded-xl border border-border/70 bg-muted"
      style:aspect-ratio={ratio}
      style:width="min(100%, {540 * ratio}px)"
    >
      <VideoStatusPoster {...args} />
    </div>
    <span class="text-[13px] text-muted-foreground">{log}</span>
  </div>
{/snippet}

<Story name="Pending on the muted inset" asChild>
  {@render frame({ phase: "pending", title: "Walkthrough" })}
</Story>

<Story name="Uploading on the muted inset" asChild>
  {@render frame({ phase: "uploading", title: "Walkthrough" })}
</Story>

<Story name="Preparing over a blurhash" asChild>
  {@render frame({ phase: "preparing", title: "Walkthrough", blurhash: BLURHASH })}
</Story>

<Story name="Preparing over a poster" asChild>
  {@render frame({ phase: "preparing", title: "Walkthrough", posterUrl: posterUrl(1280, 720) })}
</Story>

<Story name="Preparing portrait over a poster" asChild>
  {@render frame(
    { phase: "preparing", title: "Phone recording", posterUrl: posterUrl(720, 1280) },
    9 / 16,
  )}
</Story>

<Story
  name="Errored with remove"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("This video couldn't be processed.")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));
    await expect(canvas.getByText("Removed")).toBeInTheDocument();
  }}
>
  {@render frame({
    phase: "errored",
    title: "Walkthrough",
    canRemove: true,
    onRemove: () => {
      log = "Removed";
    },
  })}
</Story>

<Story name="Errored for a viewer who cannot remove" asChild>
  {@render frame({ phase: "errored", title: "Walkthrough", posterUrl: posterUrl(1280, 720) })}
</Story>

<Story name="Unavailable" asChild>
  {@render frame({ phase: "unavailable", title: "Walkthrough" })}
</Story>
