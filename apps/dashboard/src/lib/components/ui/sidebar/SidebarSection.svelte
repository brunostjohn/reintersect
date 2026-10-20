<script lang="ts">
  import type { Snippet } from "svelte";
  import type { SidebarSectionKey } from "$lib/preferences";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, cn, Sidebar } from "@reintersect/ui";
  import { analytics } from "$lib/analytics";
  import { SidebarSectionHeader, useSidebarSectionDnd } from "$lib/components/ui/sidebar/sections";
  import { useSidebarSections } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";

  interface Props {
    sectionKey: SidebarSectionKey;
    label: string;
    loading?: boolean;
    loadingLabel?: string;
    testId?: string;
    children: Snippet;
    actions?: Snippet;
  }

  const {
    sectionKey,
    label,
    loading = false,
    loadingLabel = m.common_status_loading(),
    testId,
    children,
    actions,
  }: Props = $props();

  const sections = useSidebarSections();
  const dnd = useSidebarSectionDnd();

  let toggled = $state(false);
  const open = $derived(!(sections.isCollapsed(sectionKey) || (dnd?.folded ?? false)));
  const dragSource = $derived(dnd?.isDragSource(sectionKey) ?? false);
  const animated = $derived(toggled || (dnd?.folds ?? 0) > 0);

  const handleOpenChange = (next: boolean) => {
    toggled = true;
    sections.setCollapsed(sectionKey, !next);
    analytics.capture("sidebar_section_toggled", { section: sectionKey, collapsed: !next });
  };
</script>

<Sidebar.Group
  class="group/section py-1.5"
  data-sidebar-section={sectionKey}
  data-drag-source={dragSource ? "" : undefined}
  {...testId === undefined ? {} : testIdProps(testId)}
  {@attach dnd?.section(
    () => sectionKey,
    () => label,
  )}
  {@attach dnd?.track(() => sectionKey)}
>
  <Collapsible.Root {open} onOpenChange={handleOpenChange} class={cn(dragSource && "invisible")}>
    <SidebarSectionHeader {sectionKey} {label} {loading} {loadingLabel} {dnd} {actions} />
    <Collapsible.Content
      class={cn(
        "overflow-hidden",
        animated &&
          "data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none",
      )}
    >
      <Sidebar.GroupContent> {@render children()} </Sidebar.GroupContent>
    </Collapsible.Content>
  </Collapsible.Root>
  {#if dragSource}
    <span
      class="pointer-events-none absolute inset-2 rounded-md border border-dashed border-border bg-background/50 dark:bg-white/[0.03]"
      aria-hidden="true"
      data-sidebar-section-slot=""
    ></span>
  {/if}
</Sidebar.Group>
