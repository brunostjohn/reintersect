<script lang="ts">
  import type { ModelDetails } from "@reintersect/effect/schema";
  import type {
    ModelMenuBranch,
    ModelMenuLeaf,
    ModelMenuNode,
    ModelMenuStatus,
    ModelProvider,
  } from "./types";
  import CheckIcon from "@lucide/svelte/icons/check";
  import FlaskConicalIcon from "@lucide/svelte/icons/flask-conical";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu, IsPhone } from "@reintersect/ui";
  import { Array, Match } from "effect";
  import { ClaudeIcon, OpenAIIcon } from "$lib/components/agents/icons";
  import {
    modelMenuTree,
    resolveSelectedModel,
    selectedBranchKeys,
    surfaceHasLeaves,
  } from "./modelMenuTree";

  const ROOT_SCROLL_CLASS =
    "max-h-[var(--bits-dropdown-menu-content-available-height)] overflow-y-auto overscroll-contain";
  const SUB_CONTENT_CLASS =
    "max-h-[var(--bits-menu-content-available-height)] overflow-y-auto overscroll-contain";

  interface Props {
    models: readonly ModelDetails[];
    status: ModelMenuStatus;
    selectedModelId?: string;
    placeholder?: string;
    selectedProvider?: ModelProvider;
    showProviderIcon?: boolean;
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
    disabled = false,
    onSelect,
  }: Props = $props();

  const isPhone = new IsPhone();

  let dropdownOpen = $state(false);

  const tree = $derived(modelMenuTree(models));
  const selectedModel = $derived(resolveSelectedModel(models, selectedModelId));
  const checkedModelId = $derived(selectedModel?.id ?? selectedModelId);
  const triggerLabel = $derived(selectedModel?.displayName ?? selectedModelId ?? placeholder);
  const activeBranches = $derived(selectedBranchKeys(tree, checkedModelId));
  const triggerProvider = $derived(
    showProviderIcon ? (selectedProvider ?? selectedModel?.provider) : undefined,
  );
  const triggerDisabled = $derived(disabled || status !== "ready");
  const triggerAccessibleLabel = $derived(
    status === "ready" && triggerLabel !== undefined
      ? m.agents_model_menu_trigger_label({ model: triggerLabel })
      : undefined,
  );

  const leavesOnly = (nodes: readonly ModelMenuNode[]) =>
    Array.every(nodes, (node) => node.kind === "model");
  const scrollClass = (nodes: readonly ModelMenuNode[], className: string) =>
    leavesOnly(nodes) ? className : undefined;

  const providerIcon = Match.type<ModelProvider>().pipe(
    Match.when("AnthropicClaudeCode", () => ClaudeIcon),
    Match.when("OpenAICodex", () => OpenAIIcon),
    Match.exhaustive,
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
          class="min-w-0 rounded-full bg-transparent"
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
              {@const TriggerIcon = providerIcon(triggerProvider)}
              <TriggerIcon class="size-4 shrink-0" aria-hidden="true" />
            {/if}
            <span class="truncate">{triggerLabel}</span>
          {/if}
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.agents_model_menu_label()}
    dropdownSideOffset={4}
    dropdownClass={cn("min-w-48", scrollClass(tree, ROOT_SCROLL_CLASS))}
  >
    {@render surface(tree)}
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

{#snippet surface(nodes: readonly ModelMenuNode[])}
  {#if surfaceHasLeaves(nodes, isPhone.current)}
    <DropdownContextMenu.RadioGroup value={checkedModelId ?? ""}>
      {@render entries(nodes)}
    </DropdownContextMenu.RadioGroup>
  {:else}
    {@render entries(nodes)}
  {/if}
{/snippet}

{#snippet entries(nodes: readonly ModelMenuNode[])}
  {#each nodes as node (node.key)}
    {#if node.kind === "model"}
      {@render leaf(node)}
    {:else if node.kind === "family" && isPhone.current}
      {@render inlineFamily(node)}
    {:else}
      {@render branch(node)}
    {/if}
  {/each}
{/snippet}

{#snippet inlineFamily(node: ModelMenuBranch)}
  <DropdownContextMenu.GroupHeading>{node.label}</DropdownContextMenu.GroupHeading>
  {#each node.children as child (child.key)}
    {#if child.kind === "model"}
      {@render leaf(child)}
    {/if}
  {/each}
{/snippet}

{#snippet branch(node: ModelMenuBranch)}
  <DropdownContextMenu.Sub mobileTitle={node.label}>
    <DropdownContextMenu.SubTrigger class="gap-2">
      {#if node.kind === "provider"}
        {@const BranchIcon = providerIcon(node.provider)}
        <BranchIcon class="size-4 shrink-0" />
      {:else if node.kind === "fixtures"}
        <FlaskConicalIcon class="size-4 shrink-0" />
      {/if}
      <span class="min-w-0 truncate">{node.label}</span>
      {#if activeBranches.includes(node.key)}
        <span aria-hidden="true" class="size-1.5 shrink-0 rounded-full bg-primary/50"></span>
      {/if}
    </DropdownContextMenu.SubTrigger>
    <DropdownContextMenu.SubContent dropdownClass={scrollClass(node.children, SUB_CONTENT_CLASS)}>
      {@render surface(node.children)}
    </DropdownContextMenu.SubContent>
  </DropdownContextMenu.Sub>
{/snippet}

{#snippet leaf(node: ModelMenuLeaf)}
  {@const LeafIcon = providerIcon(node.model.provider)}
  <DropdownContextMenu.RadioItem
    value={node.model.id}
    aria-label={node.model.displayName}
    class="gap-2"
    onSelect={() => onSelect(node.model)}
  >
    {#snippet children({ checked })}
      <LeafIcon class="size-4 shrink-0" />
      <span class="min-w-0 flex-1 truncate">{node.label}</span>
      <CheckIcon class={cn("shrink-0", !checked && "text-transparent")} />
    {/snippet}
  </DropdownContextMenu.RadioItem>
{/snippet}
