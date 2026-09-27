<script lang="ts" module>
  import type {
    CustomEmojiPickerItem,
    CustomEmojiPickerSection,
  } from "#lib/components/emojiPicker/index.js";
  import type { VideoReactionPickerArgs } from "./types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import { SvelteSet } from "svelte/reactivity";
  import { EmojiPicker } from "#lib/components/emojiPicker/index.js";
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";
  import { FLOATING_SURFACE_CLASS } from "./glass.ts";
  import VideoPauseOverlay from "./VideoPauseOverlay.svelte";

  const FAKE_ISLAND_CLASS = `${FLOATING_SURFACE_CLASS} h-[42px] shrink-0`;
  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const REDUCED_MOTION_NOTE =
    "Storybook cannot emulate prefers-reduced-motion from a decorator. Turn on DevTools > Rendering > Emulate CSS prefers-reduced-motion: reduce; the row then only fades in and tapping an emoji drops nothing.";

  const swatch = (fill: string) =>
    `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="3" y="3" width="26" height="26" rx="6" fill="${fill}"/></svg>`,
    )}`;

  const customItem = (name: string, fill: string): CustomEmojiPickerItem => ({
    id: `emoji_${name}`,
    name,
    src: swatch(fill),
    animated: false,
    aliases: [],
  });

  const CUSTOM_SECTIONS: CustomEmojiPickerSection[] = [
    {
      id: "workspace",
      label: "Workspace",
      icon: { kind: "emoji", glyph: "🏢" },
      source: { kind: "workspace" },
      addable: false,
      items: [customItem("shipit", "#16a34a"), customItem("lgtm", "#0ea5e9")],
    },
  ];

  const expectBarFits = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const toolbar = within(canvasElement).getByRole("toolbar");
    const buttons = within(toolbar).getAllByRole("button");

    await expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Reply at 0:01",
      "React with ❤️",
      "React with 👍",
      "React with 😂",
      "Add reaction",
    ]);
    await expect(toolbar.scrollWidth).toBeLessThanOrEqual(toolbar.clientWidth);
  };

  const { Story } = defineMeta({
    title: "Video/VideoPauseOverlay",
    component: VideoPauseOverlay,
    tags: ["autodocs"],
  });
</script>

<script lang="ts">
  const active = new SvelteSet<string>();
  let log = $state("Nothing yet");
  let scrubberElement = $state<HTMLElement | null>(null);

  const react = (emoji: string, source: string) => {
    if (active.has(emoji)) {
      active.delete(emoji);
    } else {
      active.add(emoji);
    }

    log = `${source}: ${emoji}`;
  };
</script>

{#snippet customPicker({ onSelect, fullWidth }: VideoReactionPickerArgs)}
  <EmojiPicker
    {fullWidth}
    customEmoji={{ sections: CUSTOM_SECTIONS, onSelect: (item) => onSelect(`custom:${item.id}`) }}
    onSelect={(emoji) => onSelect(emoji.skins[0]?.native ?? "")}
  />
{/snippet}

{#snippet fakeIslands()}
  <div class="absolute inset-x-2.5 bottom-2.5 flex gap-1.5">
    <div class={`${FAKE_ISLAND_CLASS} w-[138px]`}></div>
    <div class={`${FAKE_ISLAND_CLASS} flex flex-1 items-center px-3`}>
      <div bind:this={scrubberElement} class="h-[3px] w-full rounded-full bg-primary/20"></div>
    </div>
    <div class={`${FAKE_ISLAND_CLASS} w-[138px]`}></div>
  </div>
{/snippet}

{#snippet frame(initial: ReadonlyArray<string>, picker?: typeof customPicker)}
  <Tooltip.Provider>
    <div class="flex max-w-[640px] flex-col gap-3">
      <div
        class="relative aspect-video w-full overflow-hidden rounded-xl border border-border/70 bg-muted [--video-chrome-height:52px]"
      >
        {@render fakeIslands()}
        <VideoPauseOverlay
          variant="overlay"
          timeMs={42_000}
          activeEmojis={new Set([...initial, ...active])}
          onReplyAt={() => {
            log = "Reply at 0:42";
          }}
          onReact={react}
          {picker}
        />
      </div>
      <span class="text-[13px] text-muted-foreground">{log}</span>
    </div>
  </Tooltip.Provider>
{/snippet}

<Story name="Overlay stacked above the islands" asChild>{@render frame([])}</Story>

<Story name="Drops onto the scrubber" asChild>
  <Tooltip.Provider>
    <div class="flex max-w-[640px] flex-col gap-3">
      <div
        class="relative aspect-video w-full overflow-hidden rounded-xl border border-border/70 bg-muted [--video-chrome-height:52px]"
      >
        {@render fakeIslands()}
        <VideoPauseOverlay
          variant="overlay"
          timeMs={42_000}
          activeEmojis={active}
          scrubber={{ element: scrubberElement, fraction: 0.7 }}
          onReplyAt={() => {
            log = "Reply at 0:42";
          }}
          onReact={react}
        />
      </div>
      <span class="text-[13px] text-muted-foreground">{log}</span>
    </div>
  </Tooltip.Provider>
</Story>

{#snippet phoneBar(widthClass: string)}
  <Tooltip.Provider>
    <div class={`flex w-full flex-col gap-2 px-4 ${widthClass}`}>
      <div class="aspect-video w-full rounded-xl border border-border/70 bg-muted"></div>
      <VideoPauseOverlay
        variant="bar"
        phone
        timeMs={1000}
        activeEmojis={active}
        onReplyAt={() => {
          log = "Reply at 0:01";
        }}
        onReact={react}
      />
      <span class="text-[13px] text-muted-foreground">{log}</span>
    </div>
  </Tooltip.Provider>
{/snippet}

<Story name="Phone bar" globals={PHONE_VIEWPORT} play={expectBarFits} asChild>
  {@render phoneBar("max-w-[390px]")}
</Story>

<Story name="Phone bar 375" globals={PHONE_VIEWPORT} play={expectBarFits} asChild>
  {@render phoneBar("max-w-[375px]")}
</Story>

<Story name="Own reaction active" asChild>{@render frame(["❤️", "👀"])}</Story>

<Story
  name="Picker open"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Add reaction" }));
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByPlaceholderText("Search for an emoji...")).toBeInTheDocument();
  }}
>
  {@render frame([])}
</Story>

<Story
  name="Reduced motion"
  parameters={{ docs: { description: { story: REDUCED_MOTION_NOTE } } }}
  asChild
>
  {@render frame([])}
</Story>

<Story
  name="Custom emoji picker"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Add reaction" }));
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByAltText(":shipit:")).toBeInTheDocument();
  }}
>
  {@render frame([], customPicker)}
</Story>
