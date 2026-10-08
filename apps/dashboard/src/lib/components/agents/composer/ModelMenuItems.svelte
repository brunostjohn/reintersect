<script lang="ts">
  import type { ModelDetails } from "@reintersect/effect/schema";
  import type { ModelMenuBranch, ModelMenuLeaf, ModelMenuNode } from "./types";
  import CheckIcon from "@lucide/svelte/icons/check";
  import FlaskConicalIcon from "@lucide/svelte/icons/flask-conical";
  import { cn, DropdownContextMenu, IsPhone } from "@reintersect/ui";
  import { Array } from "effect";
  import {
    modelMenuTree,
    resolveSelectedModel,
    selectedBranchKeys,
    surfaceHasLeaves,
  } from "./modelMenuTree";
  import { modelProviderIcon } from "./modelProviderIcon";

  const SUB_CONTENT_CLASS =
    "max-h-[var(--bits-menu-content-available-height)] overflow-y-auto overscroll-contain";

  interface Props {
    models: readonly ModelDetails[];
    selectedModelId?: string;
    onSelect: (model: ModelDetails) => void;
  }

  const { models, selectedModelId, onSelect }: Props = $props();

  const isPhone = new IsPhone();

  const tree = $derived(modelMenuTree(models));
  const checkedModelId = $derived(
    resolveSelectedModel(models, selectedModelId)?.id ?? selectedModelId,
  );
  const activeBranches = $derived(selectedBranchKeys(tree, checkedModelId));

  const subContentClass = (nodes: readonly ModelMenuNode[]) =>
    Array.every(nodes, (node) => node.kind === "model") ? SUB_CONTENT_CLASS : undefined;
</script>

{@render surface(tree)}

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
        {@const BranchIcon = modelProviderIcon(node.provider)}
        <BranchIcon class="size-4 shrink-0" />
      {:else if node.kind === "fixtures"}
        <FlaskConicalIcon class="size-4 shrink-0" />
      {/if}
      <span class="min-w-0 truncate">{node.label}</span>
      {#if activeBranches.includes(node.key)}
        <span aria-hidden="true" class="size-1.5 shrink-0 rounded-full bg-primary/50"></span>
      {/if}
    </DropdownContextMenu.SubTrigger>
    <DropdownContextMenu.SubContent dropdownClass={subContentClass(node.children)}>
      {@render surface(node.children)}
    </DropdownContextMenu.SubContent>
  </DropdownContextMenu.Sub>
{/snippet}

{#snippet leaf(node: ModelMenuLeaf)}
  {@const LeafIcon = modelProviderIcon(node.model.provider)}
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
