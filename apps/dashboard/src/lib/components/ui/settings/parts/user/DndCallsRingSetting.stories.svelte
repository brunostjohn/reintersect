<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import DndCallsRingSettingPlayground from "./DndCallsRingSettingPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Do not disturb calls",
    component: DndCallsRingSettingPlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const expectSwitch =
    (checked: boolean) =>
    async ({ canvasElement }: PlayContext) => {
      const toggle = await within(canvasElement).findByRole("switch", {
        name: /Let calls ring during Do not disturb/,
      });

      await expect(toggle.getAttribute("aria-checked")).toBe(String(checked));
    };
</script>

<Story name="Calls ring, dark" args={{ setting: "on", theme: "dark" }} play={expectSwitch(true)} />

<Story name="Calls ring, light" args={{ setting: "on", theme: "light" }} />

<Story name="Calls silenced" args={{ setting: "off", theme: "dark" }} play={expectSwitch(false)} />

<Story name="Loading" args={{ setting: "loading", theme: "dark" }} />

<Story name="Error" args={{ setting: "error", theme: "light" }} />

<Story name="Phone" args={{ setting: "on", theme: "dark" }} globals={PHONE} />
