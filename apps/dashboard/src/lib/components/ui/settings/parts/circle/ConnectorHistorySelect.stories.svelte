<script module lang="ts">
  import type { ConnectorHistoryDays } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import ConnectorHistorySelect from "./ConnectorHistorySelect.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Connector history",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";
  const COLUMN = "mx-auto w-full max-w-[704px]";
  const HEADER =
    "flex items-start justify-between gap-3 rounded-xl border border-muted-foreground/20 px-4 py-4 sm:px-5";

  const openHistory = async (canvasElement: HTMLElement) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("combobox", { name: "Import history" }));

    return within(canvasElement.ownerDocument.body);
  };
</script>

{#snippet header(days: ConnectorHistoryDays, paid: boolean)}
  <div class={FRAME}>
    <div class={COLUMN}>
      <div class={HEADER}>
        <div class="min-w-0">
          <h2 class="text-sm font-medium">Linear teams</h2>
          <p class="mt-px text-[13px] text-muted-foreground">
            Issues and comments from linked teams are read into this circle
          </p>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <p class="mt-px text-xs leading-tight tabular-nums text-muted-foreground">
            2 of 7 linked
          </p>
          <ConnectorHistorySelect value={days} {paid} onchange={() => undefined} />
        </div>
      </div>
    </div>
  </div>
{/snippet}

<Story name="Ninety days, the default"> {@render header(90, true)} </Story>

<Story name="Thirty days"> {@render header(30, true)} </Story>

<Story name="A year of history"> {@render header(365, true)} </Story>

<Story
  name="Paid, every window open"
  play={async ({ canvasElement }) => {
    const surface = await openHistory(canvasElement);
    const year = await surface.findByRole("option", { name: /365 days/ });

    await expect(year).not.toHaveAttribute("data-disabled");
    await expect(surface.queryByRole("link", { name: "See plans" })).toBeNull();
  }}
>
  {@render header(90, true)}
</Story>

<Story
  name="Unpaid, longer windows locked"
  play={async ({ canvasElement }) => {
    const surface = await openHistory(canvasElement);
    const year = await surface.findByRole("option", { name: /365 days/ });

    await expect(year).toHaveAttribute("data-disabled");
    await expect(surface.getByRole("link", { name: "See plans" })).toBeVisible();
  }}
>
  {@render header(30, false)}
</Story>
