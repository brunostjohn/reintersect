<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import DmWaitingChipPlayground from "./DmWaitingChipPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Waiting chip",
    component: DmWaitingChipPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const chipIn = (canvasElement: HTMLElement) =>
    canvasElement.querySelector<HTMLElement>("[data-status-chip]");

  const reads =
    (label: string) =>
    async ({ canvasElement }: PlayContext) => {
      await waitFor(() => expect(chipIn(canvasElement)?.textContent?.trim()).toBe(label), SETTLE);
    };

  const showsNoChip = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(canvasElement.textContent).toContain("Alex Morgan"), SETTLE);
    expect(chipIn(canvasElement)).toBeNull();
  };
</script>

<Story
  name="Waiting on you"
  args={{ waitingOn: "viewer", theme: "dark" }}
  play={reads("Waiting on you")}
/>

<Story
  name="Waiting on them"
  args={{ waitingOn: "partner", theme: "dark" }}
  play={reads("Waiting on Alex")}
/>

<Story
  name="Waiting on you both"
  args={{ waitingOn: "both", theme: "dark" }}
  play={reads("Waiting on you both")}
/>

<Story name="Nobody waiting" args={{ waitingOn: "nobody", theme: "dark" }} play={showsNoChip} />

<Story
  name="With a subtitle, light"
  args={{ waitingOn: "viewer", subtitle: "Head of Operations", theme: "light" }}
/>

<Story
  name="Phone"
  args={{ waitingOn: "partner", subtitle: "Head of Operations", theme: "dark" }}
  globals={PHONE}
/>
