<script module lang="ts">
  import type { PublicLinkShape } from "@reintersect/effect/types/publicLink";
  import type { ComponentProps } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, within } from "storybook/test";
  import PublicLinkShapeChoice from "./PublicLinkShapeChoice.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Public links/Shape choice",
    component: PublicLinkShapeChoice,
    render: template,
    args: { value: "outcome" satisfies PublicLinkShape, messageCount: 24, onchange: fn() },
  });
</script>

{#snippet template(args: ComponentProps<typeof PublicLinkShapeChoice>)}
  <div class="w-full max-w-md bg-background p-6 text-foreground">
    <PublicLinkShapeChoice {...args} />
  </div>
{/snippet}

<Story
  name="Outcome only, the default"
  play={async ({ canvasElement }) => {
    const [first] = within(canvasElement).getAllByRole("radio");
    await expect(first).toHaveAttribute("data-testid", "public-link-shape-outcome");
    await expect(first).toHaveAttribute("aria-checked", "true");
    await expect(within(canvasElement).getByTestId("public-link-shape-whole-hint")).toHaveTextContent(
      m.public_links_dialog_shape_whole_hint_count({ count: 24 }),
    );
  }}
/>

<Story name="Whole conversation" args={{ value: "whole" }} />

<Story name="Whole conversation, one message" args={{ value: "whole", messageCount: 1 }} />

<Story
  name="No messages yet"
  args={{ messageCount: 0 }}
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("public-link-shape-whole-hint")).toHaveTextContent(
      m.public_links_dialog_shape_whole_hint(),
    );
  }}
/>

<Story name="Disabled while updating" args={{ disabled: true }} />

<Story
  name="Choosing the whole conversation"
  play={async ({ args, canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("radio", {
        name: (name) => name.startsWith(m.public_links_dialog_shape_whole()),
      }),
    );
    await expect(args.onchange).toHaveBeenCalledWith("whole");
  }}
/>
