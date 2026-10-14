<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import DmChatPlayground from "$lib/components/dms/DmChatPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Move/Request card",
    component: DmChatPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const stateOf = (canvasElement: HTMLElement) =>
    canvasElement
      .querySelector("[data-move-request-state]")
      ?.getAttribute("data-move-request-state");

  const asksForApproval = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(stateOf(canvasElement)).toBe("needsYou"), SETTLE);
    expect(canvasElement.querySelector('[data-move-preview="compact"]')).not.toBeNull();
  };

  const waitsForTheOtherPerson = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(stateOf(canvasElement)).toBe("waiting"), SETTLE);
  };
</script>

<Story
  name="Incoming, dark"
  args={{ extras: "moveIncoming", theme: "dark" }}
  play={asksForApproval}
/>

<Story name="Incoming, light" args={{ extras: "moveIncoming", theme: "light" }} />

<Story name="Incoming, phone" args={{ extras: "moveIncoming", theme: "dark" }} globals={PHONE} />

<Story
  name="Waiting for the other person, dark"
  args={{ extras: "moveWaiting", theme: "dark" }}
  play={waitsForTheOtherPerson}
/>

<Story
  name="Waiting for the other person, light"
  args={{ extras: "moveWaiting", theme: "light" }}
/>

<Story
  name="Waiting for the other person, phone"
  args={{ extras: "moveWaiting", theme: "dark" }}
  globals={PHONE}
/>

<Story name="Moved, dark" args={{ extras: "moveMoved", theme: "dark" }} />

<Story name="Moved, light" args={{ extras: "moveMoved", theme: "light" }} />

<Story name="Declined, dark" args={{ extras: "moveDeclined", theme: "dark" }} />

<Story name="Declined, light" args={{ extras: "moveDeclined", theme: "light" }} />

<Story name="Request no longer available" args={{ extras: "moveUnavailable", theme: "dark" }} />

<Story
  name="Request still loading"
  args={{ extras: "moveIncoming", extrasLoad: "loading", theme: "dark" }}
/>

<Story
  name="Request failed to load"
  args={{ extras: "moveIncoming", extrasLoad: "error", theme: "dark" }}
/>
