<script lang="ts">
  import type { ModelDetails } from "@reintersect/effect/schema";
  import type { ModelMenuStatus, ModelProvider } from "./types";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import { Array } from "effect";
  import ModelMenuItems from "./ModelMenuItems.svelte";
  import { modelMenuTree, resolveSelectedModel } from "./modelMenuTree";
  import { modelProviderIcon } from "./modelProviderIcon";

  const ROOT_SCROLL_CLASS =
    "max-h-[var(--bits-dropdown-menu-content-available-height)] overflow-y-auto overscroll-contain";

  interface Props {
    models: readonly ModelDetails[];
    status: ModelMenuStatus;
    selectedModelId?: string;
    placeholder?: string;
    selectedProvider?: ModelProvider;
    showProviderIcon?: boolean;
    showChevron?: boolean;
    disabled?: boolean;
    onSelect: (model: ModelDetails) => void;
  }

  const {
    models,
    status,
    selectedModelId,
    selectedProvider,
    placeholder,
    showProviderIcon = true,
    showChevron = false,
    disabled = false,
    onSelect,
  }: Props = $props();

  let dropdownOpen = $state(false);

  const tree = $derived(modelMenuTree(models));
  const selectedModel = $derived(resolveSelectedModel(models, selectedModelId));
  const triggerLabel = $derived(selectedModel?.displayName ?? selectedModelId ?? placeholder);
  const triggerProvider = $derived(
    showProviderIcon ? (selectedProvider ?? selectedModel?.provider) : undefined,
  );
  const triggerDisabled = $derived(disabled || status !== "ready");
  const triggerAccessibleLabel = $derived(
    status === "ready" && triggerLabel !== undefined
      ? m.agents_model_menu_trigger_label({ model: triggerLabel })
      : undefined,
  );

  const rootScrollClass = $derived(
    Array.every(tree, (node) => node.kind === "model") ? ROOT_SCROLL_CLASS : undefined,
  );
</script>

<DropdownContextMenu.Root bind:dropdownOpen>
  <DropdownContextMenu.Area
    class="flex min-w-0"
    disabled={triggerDisabled}
    shouldOpen={() => false}
  >
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          disabled={triggerDisabled}
          variant="ghost"
          class="min-w-0 rounded-full bg-transparent px-2.5 @xl:px-4"
          aria-haspopup="menu"
          aria-expanded={dropdownOpen}
          aria-label={triggerAccessibleLabel}
        >
          {#if status === "loading"}
            <LoaderCircleIcon class="size-4 animate-spin" />
            {m.agents_model_menu_loading()}
          {:else if status === "error"}
            {m.agents_model_menu_unavailable()}
          {:else if status === "empty"}
            {m.agents_model_menu_empty()}
          {:else}
            {#if triggerProvider}
              {@const TriggerIcon = modelProviderIcon(triggerProvider)}
              <TriggerIcon class="size-4 shrink-0" aria-hidden="true" />
            {/if}
            <span class="truncate">{triggerLabel}</span>
          {/if}
          {#if showChevron}
            <ChevronDownIcon class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          {/if}
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.agents_model_menu_label()}
    dropdownSideOffset={4}
    dropdownClass={cn("min-w-48", rootScrollClass)}
  >
    <ModelMenuItems {models} {selectedModelId} {onSelect} />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
