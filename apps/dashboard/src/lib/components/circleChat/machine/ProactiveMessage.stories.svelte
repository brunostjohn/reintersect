<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ProactiveAnnotationsPlayground from "./ProactiveAnnotationsPlayground.svelte";
  import ProactivePlayground from "./ProactivePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Machine/Proactive message",
    component: ProactivePlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const markNotUseful = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: "Not useful" }));
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-proactive-fold]")).not.toBeNull(),
    );
  };

  const markUseful = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: "Useful" }));
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-proactive-feedback="helpful"]')).not.toBeNull(),
    );
    await expect(canvasElement.querySelector("[data-proactive-fold]")).toBeNull();
  };

  const hoverSource = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.hover(await within(canvasElement).findByRole("button", { name: /^Mira, / }));
  };

  const unfold = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(
      await canvas.findByRole("button", { name: "Show what Reintersect said" }),
    );
    const sources = await canvas.findByRole("list", { name: "Sources" });
    await waitFor(() => expect(sources).toBeVisible());
  };
</script>

<Story name="Annotations, dark" asChild>
  <ProactiveAnnotationsPlayground theme="dark" />
</Story>

<Story name="Annotations, light" asChild>
  <ProactiveAnnotationsPlayground theme="light" />
</Story>

<Story name="Annotations, phone" globals={PHONE} asChild>
  <ProactiveAnnotationsPlayground theme="dark" />
</Story>

<Story name="Reopens a decision, dark" args={{ scenario: "reopens", theme: "dark" }} />

<Story name="Reopens a decision, light" args={{ scenario: "reopens", theme: "light" }} />

<Story name="Same topic elsewhere, dark" args={{ scenario: "same_topic", theme: "dark" }} />

<Story name="Same topic elsewhere, light" args={{ scenario: "same_topic", theme: "light" }} />

<Story name="Answers an open question, dark" args={{ scenario: "answerable", theme: "dark" }} />

<Story name="Answers an open question, light" args={{ scenario: "answerable", theme: "light" }} />

<Story name="Stuck loop, dark" args={{ scenario: "stuck", theme: "dark" }} />

<Story name="Stuck loop, light" args={{ scenario: "stuck", theme: "light" }} />

<Story name="Every case, dark" args={{ scenario: "all", theme: "dark" }} />

<Story name="Every case, light" args={{ scenario: "all", theme: "light" }} />

<Story name="Every case, phone" args={{ scenario: "all", theme: "dark" }} globals={PHONE} />

<Story name="Every case, narrow" args={{ scenario: "all", theme: "dark", width: "narrow" }} />

<Story name="Source not available yet" args={{ scenario: "unresolved", theme: "dark" }} />

<Story name="Source hovered" args={{ scenario: "answerable", theme: "dark" }} play={hoverSource} />

<Story
  name="Not useful folds it away"
  args={{ scenario: "answerable", theme: "dark" }}
  play={markNotUseful}
/>

<Story name="Dismissed, dark" args={{ scenario: "all", status: "dismissed", theme: "dark" }} />

<Story name="Dismissed, light" args={{ scenario: "all", status: "dismissed", theme: "light" }} />

<Story
  name="Dismissed, phone"
  args={{ scenario: "all", status: "dismissed", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Dismissed, opened again"
  args={{ scenario: "reopens", status: "dismissed", theme: "dark" }}
  play={unfold}
/>

<Story
  name="Useful keeps it in view"
  args={{ scenario: "answerable", theme: "dark" }}
  play={markUseful}
/>

<Story name="Marked useful" args={{ scenario: "answerable", status: "helpful", theme: "dark" }} />
