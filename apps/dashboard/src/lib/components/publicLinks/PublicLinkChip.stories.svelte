<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { Tooltip } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import PublicLinkChip from "./PublicLinkChip.svelte";

  const noop = () => undefined;

  const { Story } = defineMeta({
    title: "Dashboard/Public links/Public link chip",
    component: PublicLinkChip,
    render: template,
    args: { kind: "post", size: "row" },
  });
</script>

{#snippet template(args: ComponentProps<typeof PublicLinkChip>)}
  <Tooltip.Provider delayDuration={0}>
    <div class="flex items-center bg-background p-6 text-foreground">
      <PublicLinkChip {...args} />
    </div>
  </Tooltip.Provider>
{/snippet}

<Story
  name="Static, row"
  play={async ({ canvasElement }) => {
    const chip = within(canvasElement).getByText("Public").parentElement;

    await expect(chip?.tagName).toBe("SPAN");
    await expect(chip?.getAttribute("title")).toBeTruthy();
  }}
/>

<Story name="Static, inline decision" args={{ kind: "decision", size: "inline" }} />

<Story
  name="Button, row"
  args={{ onOpen: noop }}
  play={async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", { name: "Manage public link" });

    await userEvent.hover(button);
  }}
/>

<Story name="Button, inline decision" args={{ kind: "decision", size: "inline", onOpen: noop }} />

<Story name="Static, inline message" args={{ kind: "message", size: "inline" }} />

<Story name="Button, inline message" args={{ kind: "message", size: "inline", onOpen: noop }} />

<Story name="Button, row outcome" args={{ kind: "outcome", onOpen: noop }} />

<Story asChild name="In the post metadata row">
  <Tooltip.Provider delayDuration={0}>
    <div class="flex flex-col gap-4 bg-background p-6 text-foreground">
      <div class="flex items-center justify-between gap-3">
        <span class="text-sm font-medium leading-none">Ana Kim</span>
        <div class="flex items-center gap-1.5">
          <PublicLinkChip kind="post" size="row" onOpen={noop} />
          <span class="text-sm leading-none text-muted-foreground">Oct 7</span>
        </div>
      </div>
      <div class="flex items-center justify-between gap-3">
        <span class="text-sm font-medium leading-none">Grace Hopper</span>
        <div class="flex items-center gap-1.5">
          <PublicLinkChip kind="post" size="row" />
          <span class="text-sm leading-none text-muted-foreground">2h</span>
        </div>
      </div>
    </div>
  </Tooltip.Provider>
</Story>

<Story asChild name="In the decision label">
  <Tooltip.Provider delayDuration={0}>
    <div class="flex flex-col gap-4 bg-background p-6 text-foreground">
      <div class="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3.5">
        <span class="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          Decision
        </span>
        <PublicLinkChip kind="decision" size="inline" onOpen={noop} />
        <Ellipsis class="ml-auto size-4 text-muted-foreground" />
      </div>
    </div>
  </Tooltip.Provider>
</Story>

<Story asChild name="Narrow row with a long name">
  <Tooltip.Provider delayDuration={0}>
    <div class="w-64 bg-background p-6 text-foreground">
      <div class="flex min-w-0 items-center gap-1.5">
        <span class="min-w-0 truncate text-sm font-medium leading-none">
          Maximiliane Wolkenstein-Trautmannsdorff
        </span>
        <PublicLinkChip kind="post" size="row" onOpen={noop} />
        <span class="shrink-0 text-sm leading-none text-muted-foreground">Oct 7</span>
      </div>
    </div>
  </Tooltip.Provider>
</Story>
