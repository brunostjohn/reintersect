<script lang="ts">
  import type { AddressResolution, CodingPreviewRow } from "./types.ts";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import { m } from "@reintersect/copy/messages";
  import { PREVIEW_PATH_MAX_LENGTH } from "@reintersect/effect/previewUrls";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import {
    PREVIEW_DOT_CLASS,
    previewPresentation,
    previewTone,
  } from "$lib/components/agents/mdx/components/previewStatus";
  import { previewLabel, resolveAddress } from "./previewAddress";

  interface Props {
    previews: ReadonlyArray<CodingPreviewRow>;
    preview: CodingPreviewRow | undefined;
    path: string;
    pageUrl: string | undefined;
    loading: boolean;
    canGoBack: boolean;
    canGoForward: boolean;
    onBack: () => void;
    onForward: () => void;
    onReload: () => void;
    onPick: (previewId: string) => void;
    onResolve: (resolution: AddressResolution) => void;
  }

  const {
    previews,
    preview,
    path,
    pageUrl,
    loading,
    canGoBack,
    canGoForward,
    onBack,
    onForward,
    onReload,
    onPick,
    onResolve,
  }: Props = $props();

  const ICON_BUTTON_CLASS =
    "size-8 shrink-0 rounded-md p-0 text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0";

  let draft = $state<string>();

  const toneOf = (row: CodingPreviewRow | undefined) =>
    previewTone(previewPresentation({ row, loading: false }));

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    onResolve(
      resolveAddress({ input: draft ?? path, currentPreviewId: preview?.id ?? null, previews }),
    );
    draft = undefined;
  };

  const handleKeyDown = (event: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
    if (event.key !== "Escape") return;

    draft = undefined;
    event.currentTarget.blur();
  };
</script>

<div class="flex h-10 shrink-0 items-center gap-1 border-b border-border/70 px-1.5">
  <div class="flex shrink-0 items-center">
    <Button
      variant="ghost"
      aria-label={m.agents_panel_browser_back()}
      class={ICON_BUTTON_CLASS}
      disabled={!canGoBack}
      onclick={onBack}
    >
      <ArrowLeft class="size-4" aria-hidden="true" />
    </Button>
    <Button
      variant="ghost"
      aria-label={m.agents_panel_browser_forward()}
      class={ICON_BUTTON_CLASS}
      disabled={!canGoForward}
      onclick={onForward}
    >
      <ArrowRight class="size-4" aria-hidden="true" />
    </Button>
  </div>
  <Button
    variant="ghost"
    aria-label={m.agents_panel_browser_reload()}
    class={ICON_BUTTON_CLASS}
    disabled={pageUrl === undefined}
    onclick={onReload}
  >
    <RotateCw
      class={cn("size-3.5", loading && "animate-spin motion-reduce:animate-none")}
      aria-hidden="true"
    />
  </Button>
  <form
    class="flex h-8 min-w-0 flex-1 items-center rounded-md bg-muted/40 transition-colors focus-within:bg-background focus-within:ring-2 focus-within:ring-ring hover:bg-muted/60 focus-within:hover:bg-background"
    onsubmit={submit}
  >
    <DropdownContextMenu.Root>
      <DropdownContextMenu.Area class="flex min-w-0 max-w-[45%] shrink-0">
        <DropdownContextMenu.Button>
          {#snippet child({ props })}
            <button
              {...props}
              type="button"
              aria-label={m.agents_panel_browser_pick_preview()}
              disabled={previews.length === 0}
              class="flex h-8 min-w-0 max-w-full items-center gap-1.5 rounded-l-md pl-2.5 pr-1.5 text-[13px] text-foreground outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring disabled:text-muted-foreground disabled:hover:bg-transparent"
            >
              <span
                class={cn("size-1.5 shrink-0 rounded-full", PREVIEW_DOT_CLASS[toneOf(preview)])}
                aria-hidden="true"
              ></span>
              <span class="min-w-0 truncate">
                {preview === undefined ? m.agents_panel_browser_pick_preview() : previewLabel(preview)}
              </span>
              <ChevronDown class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          {/snippet}
        </DropdownContextMenu.Button>
      </DropdownContextMenu.Area>
      <DropdownContextMenu.Content
        mobileAccessibleLabel={m.agents_panel_browser_pick_preview()}
        dropdownAlign="start"
        dropdownSideOffset={6}
      >
        {#each previews as row (row.id)}
          <DropdownContextMenu.Item onSelect={() => onPick(row.id)}>
            <span
              class={cn("mr-2 size-1.5 shrink-0 rounded-full", PREVIEW_DOT_CLASS[toneOf(row)])}
              aria-hidden="true"
            ></span>
            <span class="min-w-0 truncate">{previewLabel(row)}</span>
            <DropdownContextMenu.Shortcut class="pl-6 font-mono tracking-normal tabular-nums">
              :{row.port}
            </DropdownContextMenu.Shortcut>
          </DropdownContextMenu.Item>
        {/each}
      </DropdownContextMenu.Content>
    </DropdownContextMenu.Root>
    <span class="h-4 w-px shrink-0 bg-border/70" aria-hidden="true"></span>
    <input
      type="text"
      inputmode="url"
      autocapitalize="off"
      autocomplete="off"
      autocorrect="off"
      spellcheck="false"
      enterkeyhint="go"
      aria-label={m.agents_panel_browser_address_label()}
      maxlength={PREVIEW_PATH_MAX_LENGTH}
      disabled={preview === undefined}
      class="h-8 min-w-0 flex-1 border-0 bg-transparent px-2 font-mono text-base text-foreground outline-none ring-0 placeholder:text-muted-foreground focus:outline-none focus-visible:ring-0 disabled:cursor-default md:text-[13px]"
      value={draft ?? (preview === undefined ? "" : path)}
      oninput={(event) => (draft = event.currentTarget.value)}
      onblur={() => (draft = undefined)}
      onfocus={(event) => event.currentTarget.select()}
      onkeydown={handleKeyDown}
    >
  </form>
  <Button
    variant="ghost"
    href={pageUrl}
    target="_blank"
    rel="noopener noreferrer"
    aria-label={m.common_actions_open_in_new_tab()}
    class={ICON_BUTTON_CLASS}
    disabled={pageUrl === undefined}
  >
    <ArrowUpRight class="size-4" aria-hidden="true" />
  </Button>
</div>
