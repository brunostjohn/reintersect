<script lang="ts">
  import type { DragDropState } from "@thisux/sveltednd";
  import type { Attachment } from "svelte/attachments";
  import type { TransitionConfig } from "svelte/transition";
  import type { FavouriteRow } from "$lib/components/favourites";
  import type { DragState } from "$lib/dnd/dragState";
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { attachDraggable, attachDroppable } from "@thisux/sveltednd";
  import { tick } from "svelte";
  import { cubicOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import { provideFavouritesRowScope, useFavourites } from "$lib/components/favourites";
  import AgentItem from "$lib/components/ui/sidebar/agents/AgentItem.svelte";
  import PersonItem from "$lib/components/ui/sidebar/people/PersonItem.svelte";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import TeamsCollapsible from "$lib/components/ui/sidebar/teams/TeamsCollapsible.svelte";
  import { beginDrag, endDrag, holdDrag, trackDragOver } from "$lib/dnd/dragState";
  import { reorderSource } from "$lib/dnd/dropRule";
  import { ROW_MOTION_MS } from "$lib/dnd/rowMotion";
  import { createRowMotion } from "$lib/dnd/rowMotion.svelte";
  import { previewOrder, resolveDrop } from "$lib/dnd/sortable";
  import { useUnreadCounts } from "$lib/hooks";

  const ROW_CLASS =
    "transition-opacity [&.drop-after]:after:content-none [&.drop-before]:before:content-none data-[drag-source]:opacity-40";
  const LIST_CLASS = "[&.drop-after]:after:content-none [&.drop-before]:before:content-none";
  const LIST_DROP_CONTAINER = "favourites-list";
  const SIDEBAR_CONTENT_GAP_PX = 8;
  const REVEAL_EASE_OUT = "cubic-bezier(0.33, 1, 0.68, 1)";

  const favourites = useFavourites();
  const sidebar = Sidebar.useSidebar();
  const unread = useUnreadCounts();
  provideFavouritesRowScope();

  let drag = $state.raw<DragState | null>(null);
  const dragging = $derived(drag !== null);
  const counts = $derived(unread.circleCounts);
  const orderedRows = $derived(
    drag === null
      ? favourites.rows
      : previewOrder({
          items: favourites.rows,
          draggedId: drag.draggedId,
          targetId: drag.targetId,
          dropPosition: drag.dropPosition,
        }),
  );
  const motion = createRowMotion(() => orderedRows.map(({ id }) => id));

  $effect(() => {
    if (drag === null || !drag.held || favourites.isPendingFor(drag.draggedId)) return;

    drag = null;
  });

  const onDragStart = (state: DragDropState<FavouriteRow>) => {
    drag = beginDrag(drag, state.sourceContainer);
  };

  const onDragOver = (state: DragDropState<FavouriteRow>) => {
    drag = trackDragOver(drag, {
      targetContainer: state.targetContainer,
      dropPosition: state.dropPosition,
      dragInput: state.dragInput,
    });
  };

  const onDragEnd = () => {
    drag = endDrag(drag);
  };

  const handleDrop = () => {
    if (drag === null || drag.held) return;

    const intent = resolveDrop({
      items: favourites.rows,
      draggedId: drag.draggedId,
      targetId: drag.targetId,
      dropPosition: drag.dropPosition,
    });

    if (intent !== null) favourites.reorder(intent, "drag");

    drag = intent === null ? null : holdDrag(drag, favourites.isPendingFor(intent.id));
  };

  const rowDrag =
    (row: () => FavouriteRow): Attachment<HTMLElement> =>
    (element) => {
      element.querySelector("a[href]")?.setAttribute("draggable", "false");

      const unmark = reorderSource(element);
      const detach = attachDraggable<FavouriteRow>(() => ({
        container: row().id,
        dragData: row(),
        disabled: sidebar.isMobile || favourites.isPendingFor(row().id),
        handle: "[data-favourite-row]",
        attributes: { draggingClass: "favourite-drag-session" },
        callbacks: { onDragStart, onDragEnd },
      }))(element);

      return () => {
        unmark();
        detach?.();
      };
    };

  const rowDrop = (row: () => FavouriteRow) =>
    attachDroppable(() => ({
      container: row().id,
      disabled: sidebar.isMobile || !dragging,
      callbacks: { onDragOver, onDrop: handleDrop },
    }));

  const listDrop = attachDroppable(() => ({
    container: LIST_DROP_CONTAINER,
    disabled: sidebar.isMobile || !dragging,
    callbacks: { onDrop: handleDrop },
  }));

  const dragSourceAttribute = (id: string) =>
    drag !== null && drag.draggedId === id && drag.targetId !== null ? "" : undefined;

  const mount = { armed: false };

  $effect(() => {
    void tick().then(() => {
      mount.armed = true;
    });
  });

  const revealOnMount: Attachment<HTMLElement> = (element) => {
    if (!mount.armed) return;

    const collapsed = { height: "0px", marginTop: `-${SIDEBAR_CONTENT_GAP_PX}px`, opacity: "0" };
    Object.assign(element.style, collapsed, { overflow: "hidden" });

    const frame = requestAnimationFrame(() => {
      const expanded = { height: `${element.scrollHeight}px`, marginTop: "0px", opacity: "1" };
      const animation = element.animate([collapsed, expanded], {
        duration: prefersReducedMotion.current ? 0 : ROW_MOTION_MS,
        easing: REVEAL_EASE_OUT,
      });

      animation.onfinish = () => {
        Object.assign(element.style, { height: "", marginTop: "", opacity: "", overflow: "" });
      };
    });

    return () => cancelAnimationFrame(frame);
  };

  const groupConceal = (node: HTMLElement): TransitionConfig => {
    const height = node.offsetHeight;

    return {
      duration: prefersReducedMotion.current ? 0 : ROW_MOTION_MS,
      easing: cubicOut,
      css: (t, u) =>
        `height: ${t * height}px; margin-top: ${-u * SIDEBAR_CONTENT_GAP_PX}px; opacity: ${t}; overflow: hidden;`,
    };
  };
</script>

{#if orderedRows.length > 0}
  <div class="shrink-0" out:groupConceal {@attach revealOnMount}>
    <SidebarSection
      sectionKey="favourites"
      label={m.sidebar_favourites_heading()}
      loading={favourites.incompleteWithData}
      loadingLabel={m.sidebar_favourites_loading()}
      testId="favouritesSidebar"
    >
      <Sidebar.Menu class={LIST_CLASS} {@attach listDrop}>
        {#each orderedRows as row (row.id)}
          {#if row.team?.teamMembers}
            <TeamsCollapsible
              isOwner={row.team.teamMembers.role === "owner"}
              team={row.team}
              lastSeenActivityId={row.team.teamMembers.lastSeenActivityId}
              chatReadEntryId={row.team.teamMembers.chatReadEntryId}
              notificationMode={row.team.teamMembers.notificationMode}
              notificationsMutedAt={row.team.teamMembers.notificationsMutedAt}
              notificationsMutedUntil={row.team.teamMembers.notificationsMutedUntil}
              notificationCount={counts[row.team.id] ?? 0}
              class={ROW_CLASS}
              data-favourite-row=""
              data-drag-source={dragSourceAttribute(row.id)}
              {@attach rowDrag(() => row)}
              {@attach rowDrop(() => row)}
              {@attach motion.track(() => row.id)}
            />
          {:else if row.person?.user}
            <PersonItem
              id={row.person.id}
              user={row.person.user}
              conversation={row.person.fromConversations}
              timeZone={row.person.timeZone}
              class={ROW_CLASS}
              data-favourite-row=""
              data-drag-source={dragSourceAttribute(row.id)}
              {@attach rowDrag(() => row)}
              {@attach rowDrop(() => row)}
              {@attach motion.track(() => row.id)}
            />
          {:else if row.memberAgentConversation}
            <AgentItem
              agent={row.memberAgentConversation}
              class={ROW_CLASS}
              data-favourite-row=""
              data-drag-source={dragSourceAttribute(row.id)}
              {@attach rowDrag(() => row)}
              {@attach rowDrop(() => row)}
              {@attach motion.track(() => row.id)}
            />
          {/if}
        {/each}
      </Sidebar.Menu>
    </SidebarSection>
  </div>
{/if}
