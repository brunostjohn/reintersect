<script lang="ts">
  import SearchIcon from "@lucide/svelte/icons/search";
  import { cn } from "@reintersect/ui/utils";
  import {
    providerFromParam,
    workspaceIntegrationFor,
  } from "$lib/components/ui/settings/parts/organisation/integrations/definitions";
  import { presentToolkit } from "./providerPresentation";
  import ToolkitLogo from "./ToolkitLogo.svelte";

  interface Props {
    slug: string;
    name?: string;
    size?: "sm" | "md" | "lg";
    class?: string;
  }

  const ICON_SIZE_CLASSES = { sm: "size-3", md: "size-3.5", lg: "size-[18px]" } as const;
  const SIZE_CLASSES = {
    sm: "size-4 rounded-sm",
    md: "size-6 rounded-md",
    lg: "size-8 rounded-lg",
  } as const;
  const PLATE_CLASS =
    "bg-card ring-black/10 dark:ring-white/15 relative grid shrink-0 place-items-center ring-1";

  const { slug, name = slug, size = "md", class: className }: Props = $props();

  const presentation = $derived(presentToolkit({ slug, name }));
  const sizeClass = $derived(SIZE_CLASSES[size]);
  const provider = $derived(providerFromParam(slug));
  const IntegrationIcon = $derived(
    provider === null ? null : workspaceIntegrationFor(provider).icon,
  );
</script>

{#if presentation.kind === "webSearch"}
  <span aria-hidden="true" class={cn(PLATE_CLASS, sizeClass, className)}>
    <SearchIcon class={ICON_SIZE_CLASSES[size]} />
  </span>
{:else if IntegrationIcon}
  <span aria-hidden="true" class={cn(PLATE_CLASS, sizeClass, className)}>
    <IntegrationIcon class={ICON_SIZE_CLASSES[size]} />
  </span>
{:else}
  <ToolkitLogo {slug} {size} class={className} />
{/if}
