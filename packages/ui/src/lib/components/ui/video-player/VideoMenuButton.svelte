<script lang="ts">
  import type { Snippet } from "svelte";
  import type { MediaState } from "./mediaState.svelte.ts";
  import * as Dropdown from "#lib/components/ui/dropdown-menu/index.js";
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    label: string;
    media: MediaState;
    children: Snippet;
    menu: Snippet;
    disabled?: boolean;
    class?: string;
  }

  const { label, media, children, menu, disabled = false, class: className }: Props = $props();

  const triggerId = $props.id();

  let open = $state(false);

  const portalTarget = $derived(media.fullscreen ? media.controller : null);

  // i18n-ignore: media-chrome hotkey names
  const MEDIA_CHROME_KEYS = { keysused: "Enter Space ArrowUp ArrowDown" };

  const TRIGGER_CLASS =
    "flex size-[var(--video-menu-button-size)] shrink-0 items-center justify-center rounded-full outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 aria-expanded:bg-muted/60 [&_svg]:size-[var(--media-button-icon-width)]";

  $effect(() => {
    if (!open) return;

    media.holdChrome(true);

    return () => media.holdChrome(false);
  });

  const stopMediaHotkeys = (event: KeyboardEvent) => event.stopPropagation();
</script>

<Dropdown.Root bind:open>
  <Dropdown.Trigger id={triggerId} {disabled}>
    {#snippet child({ props })}
      <Tooltip.Root delayDuration={700} disabled={open} ignoreNonKeyboardFocus>
        <Tooltip.Trigger
          {...props}
          {...MEDIA_CHROME_KEYS}
          id={triggerId}
          {disabled}
          aria-label={label}
          class={cn(TRIGGER_CLASS, className)}
        >
          {@render children()}
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content side="bottom" sideOffset={8} collisionPadding={8}
            >{label}</Tooltip.Content
          >
        </Tooltip.Portal>
      </Tooltip.Root>
    {/snippet}
  </Dropdown.Trigger>
  <Dropdown.Content
    side="top"
    align="end"
    sideOffset={8}
    collisionPadding={8}
    portalProps={{ to: portalTarget ?? "body" }}
    class="min-w-36 motion-reduce:animate-none"
    onkeyup={stopMediaHotkeys}
  >
    {@render menu()}
  </Dropdown.Content>
</Dropdown.Root>
