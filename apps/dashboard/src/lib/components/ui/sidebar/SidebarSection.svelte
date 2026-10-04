<script lang="ts">
  import type { Snippet } from "svelte";
  import type { SidebarSectionKey } from "$lib/preferences";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, cn, mergeProps, Sidebar } from "@reintersect/ui";
  import StaggeredShow from "@reintersect/ui/components/StaggeredShow";
  import { analytics } from "$lib/analytics";
  import { useSidebarSections } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";

  interface Props {
    sectionKey: SidebarSectionKey;
    label: string;
    loading?: boolean;
    loadingLabel?: string;
    testId?: string;
    children: Snippet;
  }

  const {
    sectionKey,
    label,
    loading = false,
    loadingLabel = m.common_status_loading(),
    testId,
    children,
  }: Props = $props();

  const sections = useSidebarSections();

  let toggled = $state(false);
  const open = $derived(!sections.isCollapsed(sectionKey));

  const handleOpenChange = (next: boolean) => {
    toggled = true;
    sections.setCollapsed(sectionKey, !next);
    analytics.capture("sidebar_section_toggled", { section: sectionKey, collapsed: !next });
  };
</script>

<Sidebar.Group class="group/section" {...testId === undefined ? {} : testIdProps(testId)}>
  <Collapsible.Root {open} onOpenChange={handleOpenChange}>
    <Sidebar.GroupLabel>
      {#snippet child({ props })}
        <Collapsible.Trigger
          {...mergeProps(props, {
            class: cn(
              props.class as string | undefined,
              "group/trigger flex w-full min-w-0 items-center justify-start gap-2 font-semibold uppercase transition-colors hover:text-sidebar-foreground",
            ),
          })}
        >
          <span>{label}</span>
          {#if loading}
            <StaggeredShow delay={300}>
              <LoaderCircle
                class="size-3.5 shrink-0 animate-spin text-muted-foreground"
                aria-label={loadingLabel}
              />
            </StaggeredShow>
          {/if}
          <span
            class="ml-auto flex opacity-0 transition-opacity group-hover/section:opacity-100 group-focus-visible/trigger:opacity-100 group-data-[state=closed]/trigger:opacity-100 [@media(hover:none)]:opacity-100"
          >
            <ChevronDown
              class="size-3.5 shrink-0 transition-transform group-data-[state=closed]/trigger:-rotate-90"
            />
          </span>
        </Collapsible.Trigger>
      {/snippet}
    </Sidebar.GroupLabel>
    <Collapsible.Content
      class={cn(
        "overflow-hidden",
        toggled &&
          "data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down",
      )}
    >
      <Sidebar.GroupContent> {@render children()} </Sidebar.GroupContent>
    </Collapsible.Content>
  </Collapsible.Root>
</Sidebar.Group>
