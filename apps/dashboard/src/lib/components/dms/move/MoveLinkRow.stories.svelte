<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import DmChatPlayground from "$lib/components/dms/DmChatPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Move/Link row",
    component: DmChatPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const linksToTheConversation = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(
      () =>
        expect(canvasElement.querySelector("[data-chat-move-link] a")?.getAttribute("href")).toBe(
          "/circles/offsite/conversation/post-offsite-date",
        ),
      { timeout: 10_000 },
    );
  };
</script>

<Story
  name="Populated, dark"
  args={{ extras: "moveMoved", theme: "dark" }}
  play={linksToTheConversation}
/>

<Story name="Populated, light" args={{ extras: "moveMoved", theme: "light" }} />

<Story name="Phone" args={{ extras: "moveMoved", theme: "dark" }} globals={PHONE} />

<Story
  name="Circle still loading"
  args={{ extras: "moveMoved", extrasLoad: "loading", theme: "dark" }}
/>

<Story
  name="Circle failed to load"
  args={{ extras: "moveMoved", extrasLoad: "error", theme: "dark" }}
/>
