<script lang="ts">
  import type { Component, Snippet } from "svelte";
  import type { CodeBlockFileLabel } from "./types.ts";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ChevronUp from "@lucide/svelte/icons/chevron-up";
  import ChevronsDownUp from "@lucide/svelte/icons/chevrons-down-up";
  import ClipboardCopy from "@lucide/svelte/icons/clipboard-copy";
  import WrapText from "@lucide/svelte/icons/wrap-text";
  import { m } from "@reintersect/copy/messages";
  import {
    CODE_BLOCK_COLLAPSE_LINES,
    formatLanguageLabel,
  } from "@reintersect/tiptap/isomorphic/codeBlock";
  import { copyTextToClipboard } from "@reintersect/ui/clipboard";
  import AsyncActionButton from "@reintersect/ui/components/AsyncActionButton";
  import Button from "@reintersect/ui/components/Button";
  import ProgressiveBlur from "@reintersect/ui/components/ProgressiveBlur";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { useIsPhone } from "@reintersect/ui/isMobile";
  import { useActionFeedback } from "@reintersect/ui/useActionFeedback";
  import { cn } from "@reintersect/ui/utils";
  import { captureException } from "@sentry/svelte";
  import { untrack } from "svelte";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import { useRichContentActions } from "#svelte/richContentActions.ts";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import LanguageSelect from "./LanguageSelect.svelte";

  const CODE_BLOCK_WRAP_STORAGE_KEY = "reintersect.tiptap.codeBlock.wrap";
  const FILE_CONTROLS_REVEAL =
    "md:max-w-0 md:translate-x-1 md:opacity-0 md:group-hover/node-codeblock:max-w-48 md:group-hover/node-codeblock:translate-x-0 md:group-hover/node-codeblock:opacity-100 md:group-focus-within/node-codeblock:max-w-48 md:group-focus-within/node-codeblock:translate-x-0 md:group-focus-within/node-codeblock:opacity-100";

  const readStoredWrapped = () => {
    try {
      return localStorage.getItem(CODE_BLOCK_WRAP_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  };

  const writeStoredWrapped = (nextWrapped: boolean) => {
    try {
      localStorage.setItem(CODE_BLOCK_WRAP_STORAGE_KEY, nextWrapped ? "true" : "false");
    } catch {
      // Ignore unavailable storage; wrapping still works for the current block.
    }
  };

  interface Props {
    language: string | null;
    lineCount: number;
    copyText: () => string;
    /** When provided, the chrome renders a language dropdown; otherwise a static label. */
    onLanguageChange?: (language: string | null) => void;
    /** Keeps the block expanded regardless of local state (e.g. cursor inside in edit mode). */
    forceExpand?: boolean;
    expanded?: boolean;
    onExpandedChange?: (expanded: boolean) => void;
    file?: CodeBlockFileLabel;
    actions?: Snippet;
    children: Snippet;
  }

  const {
    language,
    lineCount,
    copyText,
    onLanguageChange,
    forceExpand = false,
    expanded: controlledExpanded,
    onExpandedChange,
    file,
    actions,
    children,
  }: Props = $props();

  const interactive = useRichContentInteractive();
  const hydration = useContentHydration();

  let isHovering = $state(false);
  let wrapped = $state(hydration.current && readStoredWrapped());
  let localExpanded = $state(false);
  const isPhone = useIsPhone();

  const expanded = $derived(controlledExpanded ?? localExpanded);
  const collapsible = $derived(lineCount > CODE_BLOCK_COLLAPSE_LINES);
  const collapsed = $derived(collapsible && !(expanded || forceExpand));
  const showCollapseToggle = $derived(collapsible && expanded && !forceExpand);

  const setExpanded = (next: boolean) => {
    localExpanded = next;
    onExpandedChange?.(next);
  };

  // Entering the block (cursor/selection in edit mode) latches it open: moving
  // the selection back out must not auto-collapse, only the Collapse pill does.
  $effect(() => {
    if (forceExpand) {
      untrack(() => setExpanded(true));
    }
  });

  $effect(() => {
    if (hydration.current) wrapped = readStoredWrapped();
  });

  const copyFeedback = useActionFeedback(() => ({
    visible: isHovering || isPhone.current,
    showFailedState: true,
    tooltips: {
      running: m.common_status_copying(),
      completed: m.common_status_copied_exclaim(),
      idle: m.editor_code_block_copy(),
      failed: m.common_feedback_copy_failed_try_again(),
      toast: m.editor_code_block_copy_toast(),
    },
  }));

  const copyCode = async () => {
    const text = copyText();
    if (!text) return;

    try {
      await copyTextToClipboard(text);
    } catch (error) {
      captureException(error);
      throw error;
    }
  };

  const contextActions = useRichContentActions(() => [
    {
      id: "code-block.copy-contents",
      label: m.editor_code_block_copy_contents(),
      icon: ClipboardCopy,
      enabled: copyText().length > 0 && !copyFeedback.running,
      execute: () => copyFeedback.run(copyCode),
    },
  ]);

  const toggleWrapped = () => {
    const nextWrapped = !wrapped;
    wrapped = nextWrapped;
    writeStoredWrapped(nextWrapped);
  };

  const collapseFromToolbar = (event: MouseEvent) => {
    const target = event.currentTarget;
    if (target instanceof HTMLButtonElement) {
      target.blur();
    }
    setExpanded(false);
  };
</script>

{#snippet inertToolButton(Icon: Component<{ class?: string }>)}
  <Button
    variant="ghost"
    tabindex={-1}
    aria-hidden="true"
    class="flex h-7 w-7 flex-row rounded-none bg-transparent p-0 text-muted-foreground"
  >
    <Icon class="size-4" />
  </Button>
{/snippet}

<div
  class={cn(
    // whitespace-normal collapses indentation text nodes around the pre, which would otherwise
    // render as phantom space under ProseMirror's `white-space: pre-wrap` (read-only trees
    // carry the ProseMirror class too). The pre re-establishes its own white-space via CSS.
    "group/node-codeblock relative whitespace-normal",
    file ? "my-0" : "my-4",
    wrapped && "code-block-wrapped",
  )}
  role="presentation"
  {@attach contextActions}
  onmouseenter={() => (isHovering = true)}
  onmouseleave={() => (isHovering = false)}
>
  <div
    contenteditable="false"
    data-rei-copy-ignore
    class={cn(
      "absolute right-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-row items-center gap-0.5 rounded-xl px-1",
      !file &&
        "opacity-100 md:opacity-0 md:focus-within:opacity-100 md:group-hover/node-codeblock:opacity-100",
      "border border-card-foreground/15 bg-primary-foreground text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75",
    )}
  >
    <div
      class={cn(
        "shrink-0 overflow-hidden transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none",
        showCollapseToggle
          ? "w-7 scale-100 opacity-100"
          : "pointer-events-none w-0 scale-90 opacity-0",
        file && FILE_CONTROLS_REVEAL,
      )}
      aria-hidden={!showCollapseToggle}
    >
      {#if collapsible && interactive.current}
        <Tooltip.Root>
          <Tooltip.Trigger>
            {#snippet child({ props: _collapseTriggerProps })}
              <Button
                {..._collapseTriggerProps}
                variant="ghost"
                class="flex h-7 w-7 flex-row rounded-none bg-transparent p-0 text-muted-foreground hover:bg-transparent hover:text-foreground"
                tabindex={showCollapseToggle ? 0 : -1}
                aria-label={m.editor_code_block_collapse_label()}
                onclick={collapseFromToolbar}
              >
                <ChevronsDownUp class="size-4" />
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content side="bottom">{m.common_actions_collapse()}</Tooltip.Content>
        </Tooltip.Root>
      {:else if collapsible}
        {@render inertToolButton(ChevronsDownUp)}
      {/if}
    </div>
    {#if file}
      <span class="flex min-w-0 items-center gap-1 whitespace-nowrap px-2 text-xs">
        <span class="truncate font-medium text-foreground" title={file.name}>{file.name}</span>
        <span class="shrink-0 text-muted-foreground">· {file.size}</span>
      </span>
    {:else if onLanguageChange && interactive.current}
      <LanguageSelect {language} {onLanguageChange} />
    {:else}
      <span class="min-w-0 break-words px-2 text-xs text-muted-foreground" data-code-language
        >{formatLanguageLabel(language)}</span
      >
    {/if}
    <div
      class={cn(
        "flex shrink-0 flex-row items-center gap-0.5",
        file &&
          `overflow-hidden transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none ${FILE_CONTROLS_REVEAL}`,
      )}
    >
      {#if interactive.current}
        <Tooltip.Root>
          <Tooltip.Trigger>
            {#snippet child({ props: _tooltipTriggerProps })}
              <Button
                {..._tooltipTriggerProps}
                variant="ghost"
                class={cn(
                  "flex h-7 w-7 flex-row rounded-none bg-transparent p-0 text-muted-foreground hover:bg-transparent hover:text-foreground",
                  wrapped && "text-foreground",
                )}
                aria-pressed={wrapped}
                aria-label={wrapped ? m.editor_code_block_unwrap_label() : m.editor_code_block_wrap_label()}
                onclick={toggleWrapped}
              >
                <WrapText class="size-4" />
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content side="bottom"
            >{wrapped ? m.editor_code_block_unwrap() : m.editor_code_block_wrap()}</Tooltip.Content
          >
        </Tooltip.Root>
        <AsyncActionButton
          feedback={copyFeedback}
          run={copyCode}
          aria-label={m.editor_code_block_copy()}
        >
          <ClipboardCopy class="size-4" />
        </AsyncActionButton>
      {:else}
        {@render inertToolButton(WrapText)}
        {@render inertToolButton(ClipboardCopy)}
      {/if}
      {@render actions?.()}
    </div>
  </div>

  <div
    class={cn("code-block-body", collapsed && "code-block-collapsed cursor-pointer")}
    role="presentation"
    onmousedown={() => {
      // Expanding on mouse down lets the same gesture continue into a text selection.
      if (collapsed) {
        setExpanded(true);
      }
    }}
  >
    {@render children()}
  </div>

  {#if collapsed}
    <ProgressiveBlur
      height="6rem"
      class="inset-x-1 bottom-1 z-[1] rounded-b-[6px]"
      blurLevels={[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5]}
    />
  {/if}

  {#if collapsible && !forceExpand}
    <div contenteditable="false" class="absolute bottom-3 left-1/2 z-20 -translate-x-1/2">
      <Button
        variant="ghost"
        class={cn(
          "flex h-7 items-center gap-1.5 rounded-full border border-card-foreground/10 bg-primary-foreground/90 px-3 text-xs font-normal text-muted-foreground",
          "shadow-sm backdrop-blur-sm hover:bg-primary-foreground hover:text-muted-foreground dark:backdrop-brightness-75",
          "opacity-100 transition-opacity duration-200 ease-out motion-reduce:transition-none",
          "md:opacity-0 md:focus-visible:opacity-100 md:group-hover/node-codeblock:opacity-100",
        )}
        aria-label={collapsed
          ? m.editor_code_block_expand_label({ count: lineCount })
          : m.editor_code_block_collapse_label()}
        onclick={() => setExpanded(collapsed)}
      >
        {#if collapsed}
          <ChevronDown class="size-3.5" />
        {:else}
          <ChevronUp class="size-3.5" />
        {/if}
        {collapsed ? m.editor_code_block_expand({ count: lineCount }) : m.common_actions_collapse()}
      </Button>
    </div>
  {/if}
</div>
