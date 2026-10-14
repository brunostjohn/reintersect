<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import DmChatPlayground from "$lib/components/dms/DmChatPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Promise chips in a thread",
    component: DmChatPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const chipOn = (canvasElement: HTMLElement, messageId: string, promiseId: string) =>
    canvasElement.querySelector(
      `[data-chat-message="${messageId}"] [data-chat-promise="${promiseId}"]`,
    );

  const chipsSitOnTheirMessages = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(chipOn(canvasElement, "dm-x-confirm", "promise-confirm")).not.toBeNull(),
      SETTLE,
    );
    expect(canvasElement.querySelectorAll("[data-chat-promise]")).toHaveLength(4);
  };

  const chipFollowsTheNewerMessage = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () =>
        expect(chipOn(canvasElement, "dm-x-redate", "promise-confirm")?.textContent).toContain(
          "You, due",
        ),
      SETTLE,
    );
    expect(chipOn(canvasElement, "dm-x-confirm", "promise-confirm")).toBeNull();
    expect(canvasElement.querySelectorAll('[data-chat-promise="promise-confirm"]')).toHaveLength(1);
  };
</script>

<Story
  name="Populated, dark"
  args={{ extras: "promises", theme: "dark" }}
  play={chipsSitOnTheirMessages}
/>

<Story name="Populated, light" args={{ extras: "promises", theme: "light" }} />

<Story name="Phone" args={{ extras: "promises", theme: "dark" }} globals={PHONE} />

<Story
  name="Re-dated by a later message, dark"
  args={{ extras: "promiseRedated", theme: "dark" }}
  play={chipFollowsTheNewerMessage}
/>

<Story
  name="Re-dated by a later message, light"
  args={{ extras: "promiseRedated", theme: "light" }}
/>

<Story name="Loading" args={{ extras: "promises", extrasLoad: "loading", theme: "dark" }} />

<Story name="Error" args={{ extras: "promises", extrasLoad: "error", theme: "dark" }} />

<Story name="Empty, no promises" args={{ extras: "followUps", theme: "dark" }} />
