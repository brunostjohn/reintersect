<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ConnectionsPlayground from "./ConnectionsPlayground.svelte";
  import { STORY_READ_ONLY_URL } from "./connectSettingsStoryFixtures";
  import ReadOnlyLinkSection from "./ReadOnlyLinkSection.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle connections/Read-only link",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  name="Link loaded"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(await canvas.findByText(STORY_READ_ONLY_URL)).toBeInTheDocument();
  await expect(canvas.getByRole("button", { name: "Copy" })).toBeEnabled();
  await expect(canvas.getByRole("button", { name: "Rotate link" })).toBeEnabled();
}}
>
  <ConnectionsPlayground>
    <div class="mx-auto mt-8 max-w-[624px]">
      <ReadOnlyLinkSection connectionId="connection-story" />
    </div>
  </ConnectionsPlayground>
</Story>

<Story
  name="Loading"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const status = canvas.getByRole("status", { name: "Loading the read-only link" });
  await expect(status).toBeInTheDocument();
}}
>
  <ConnectionsPlayground linkPending>
    <div class="mx-auto mt-8 max-w-[624px]">
      <ReadOnlyLinkSection connectionId="connection-story" />
    </div>
  </ConnectionsPlayground>
</Story>

<Story
  name="Load fails"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(await canvas.findByText("Couldn't load the read-only link.")).toBeInTheDocument();
  await expect(canvas.getByRole("button", { name: "Retry" })).toBeInTheDocument();
}}
>
  <ConnectionsPlayground failing>
    <div class="mx-auto mt-8 max-w-[624px]">
      <ReadOnlyLinkSection connectionId="connection-story" />
    </div>
  </ConnectionsPlayground>
</Story>
