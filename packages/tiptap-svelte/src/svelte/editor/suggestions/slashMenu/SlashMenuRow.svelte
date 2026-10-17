<script lang="ts">
  import type { SlashMenuItem } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import IntegrationAppMark from "#svelte/nodes/externalReference/providers/integration/IntegrationAppMark.svelte";
  import {
    MENU_LABEL_CLASS,
    MENU_ROW_CLASS,
    MENU_ROW_DESCRIPTION_CLASS,
    MENU_ROW_ICON_CLASS,
    MENU_ROW_TEXT_CLASS,
    MENU_ROW_TITLE_CLASS,
  } from "./menuRow.ts";

  interface Props {
    item: SlashMenuItem;
    index: number;
    active: boolean;
    onrun: () => void;
    onhover: () => void;
  }

  const { item, index, active, onrun, onhover }: Props = $props();

  const id = $props.id();

  const marked = $derived(
    item.iconUrl !== undefined || item.kind === "command" || item.kind === "block",
  );
  const describedBy = $derived(
    item.detail
      ? `${id}-options ${id}-detail ${id}-description`
      : `${id}-options ${id}-description`,
  );
</script>

<button
  type="button"
  role="menuitem"
  data-slash-row={index}
  aria-labelledby="{id}-title"
  aria-describedby={describedBy}
  class={cn(MENU_ROW_CLASS, active && "bg-muted/50")}
  onmousedown={(event) => event.preventDefault()}
  onclick={onrun}
  onmouseenter={onhover}
>
  <span class={MENU_ROW_ICON_CLASS}>
    {#if marked}
      <IntegrationAppMark
        app={{ name: item.title, iconUrl: item.iconUrl, iconSrcset: item.iconSrcset }}
        size="row"
      />
    {:else}
      <item.icon class="size-4 text-muted-foreground" />
    {/if}
  </span>
  <span class={MENU_ROW_TEXT_CLASS}>
    <span class="flex min-w-0 items-center gap-2">
      <span
        class="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden [mask-image:linear-gradient(to_right,#000_calc(100%-1.5rem),transparent)]"
      >
        <span id="{id}-title" class={cn(MENU_ROW_TITLE_CLASS, "shrink-0 whitespace-nowrap")}
          >{item.title}</span
        >
        <span id="{id}-options" class="contents">
          {#each item.commandOptions ?? [] as option (option.name)}
            <span
              class={cn("inline-flex h-[18px] shrink-0 items-center whitespace-nowrap rounded-[5px] border px-1.5 text-[11px] font-medium leading-4", option.required ? "border-transparent bg-muted-foreground/10 text-primary/75" : "border-dashed border-muted-foreground/40 text-muted-foreground")}
            >
              {option.name}
              {#if !option.required}
                <span class="sr-only">{m.app_commands_option_optional()}</span>
              {/if}
            </span>
          {/each}
        </span>
      </span>
      {#if item.detail}
        <span id="{id}-detail" class={cn(MENU_LABEL_CLASS, "max-w-[45%] shrink-0 truncate")}
          >{item.detail}</span
        >
      {/if}
    </span>
    <span id="{id}-description" class={cn(MENU_ROW_DESCRIPTION_CLASS, "truncate")}
      >{item.description}</span
    >
  </span>
</button>
