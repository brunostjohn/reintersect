<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor } from "storybook/test";
  import PaneDecisionCardPlayground from "./PaneDecisionCardPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Pane decision card",
    component: PaneDecisionCardPlayground,
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const expand = async ({ canvasElement }: PlayContext) => {
    const toggle = await waitFor(() => {
      const button = canvasElement.querySelector<HTMLElement>("[data-pane-decision-toggle]");

      expect(button).not.toBeNull();

      return button;
    });

    if (!toggle) return;

    await userEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-expanded")).toBe("true"));
  };
</script>

<Story name="Current decision, dark" args={{ theme: "dark", state: "current" }} />

<Story name="Current decision, light" args={{ theme: "light", state: "current" }} />

<Story name="Expanded, dark" args={{ theme: "dark", state: "current" }} play={expand} />

<Story name="Expanded, light" args={{ theme: "light", state: "current" }} play={expand} />

<Story
  name="Updated, then superseded, dark"
  args={{ theme: "dark", state: "superseded", updated: true }}
/>

<Story name="Loading, dark" args={{ theme: "dark", state: "loading" }} />

<Story name="Couldn't load, dark" args={{ theme: "dark", state: "error" }} />

<Story name="Removed, dark" args={{ theme: "dark", state: "removed" }} />

<Story
  name="Phone, expanded, dark"
  args={{ theme: "dark", state: "current" }}
  globals={PHONE}
  play={expand}
/>
