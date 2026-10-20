<script lang="ts">
  import type { DragDropState } from "@thisux/sveltednd";
  import type { Attachment } from "svelte/attachments";
  import type { CircleBookmarkSurface } from "$lib/analytics";
  import type { BookmarkDragState, BookmarkRow } from "./types";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { TEAM_BOOKMARK_LIMIT } from "@reintersect/effect/schema";
  import { cn, IsPhone } from "@reintersect/ui";
  import { attachDraggable, attachDroppable } from "@thisux/sveltednd";
  import { SvelteSet } from "svelte/reactivity";
  import { setDragPreview } from "$lib/dnd/dragPreview";
  import { endDrag, holdDrag } from "$lib/dnd/dragState";
  import { reorderSource } from "$lib/dnd/dropRule";
  import { createRowMotion } from "$lib/dnd/rowMotion.svelte";
  import BookmarkFolderRow from "./BookmarkFolderRow.svelte";
  import BookmarkLinkRow from "./BookmarkRow.svelte";
  import { openAddBookmarkDialog } from "./bookmarkDialogState.svelte";
  import {
    BOOKMARK_ADD_ROW_CLASS,
    BOOKMARK_SECTION_TITLE_CLASS,
    DROP_INDICATOR_RESET_CLASS,
  } from "./bookmarkRowStyles";
  import {
    beginBookmarkDrag,
    childrenCount,
    flattenTree,
    previewBookmarkOrder,
    resolveBookmarkDrop,
    resolveBookmarkDropPosition,
    siblingsOf,
    trackBookmarkDragOver,
  } from "./bookmarkTree";
  import { useCircleBookmarks } from "./useCircleBookmarks.svelte";

  interface Props {
    teamId: string;
    rows: ReadonlyArray<BookmarkRow>;
    canManage: boolean;
    initialLoading?: boolean;
    showTitle?: boolean;
    showAdd?: boolean;
    surface?: CircleBookmarkSurface;
    actionsVisible?: boolean;
    class?: string;
  }

  const {
    teamId,
    rows,
    canManage,
    initialLoading = false,
    showTitle = true,
    showAdd = true,
    surface: bookmarkSurface = "sidebar",
    actionsVisible = false,
    class: className,
  }: Props = $props();

  const bookmarks = useCircleBookmarks(() => ({ teamId, rows }));
  const isPhone = new IsPhone();

  const expanded = new SvelteSet<string>();
  const collapsing = new SvelteSet<string>();
  const pointer: { y: number | null } = { y: null };

  let drag = $state.raw<BookmarkDragState | null>(null);
  const dragging = $derived(drag !== null);
  const rowsById = $derived(new Map(bookmarks.rows.map((row) => [row.id, row])));
  const orderedRows = $derived(
    drag === null
      ? flattenTree({ rows: bookmarks.rows, expanded })
      : previewBookmarkOrder({
          rows: bookmarks.rows,
          draggedId: drag.draggedId,
          targetId: drag.placement?.targetId ?? null,
          dropPosition: drag.placement?.dropPosition ?? null,
          expanded,
        }),
  );
  const motion = createRowMotion(() => orderedRows.map(({ row, depth }) => `${row.id}:${depth}`), {
    enter: "reveal",
    ready: () => !initialLoading,
  });

  const showSection = $derived(rows.length > 0);

  $effect(() => {
    if (drag === null || !drag.held || bookmarks.isPendingFor(drag.draggedId)) return;

    drag = null;
  });

  $effect(() => {
    if (!dragging) return;

    const track = (event: PointerEvent | DragEvent) => {
      pointer.y = event.clientY;
    };

    document.addEventListener("pointermove", track, { capture: true, passive: true });
    document.addEventListener("dragover", track, { capture: true });

    return () => {
      document.removeEventListener("pointermove", track, { capture: true });
      document.removeEventListener("dragover", track, { capture: true });
      pointer.y = null;
    };
  });

  const childIds = (folderId: string) =>
    siblingsOf({ rows: bookmarks.rows, parentId: folderId }).map((row) => row.id);

  const openFolder = (id: string) => {
    if (collapsing.delete(id)) motion.expand(childIds(id));
    expanded.add(id);
  };

  const closeFolder = (id: string) => {
    collapsing.add(id);
    void motion.collapse(childIds(id)).then((finished) => {
      if (finished && collapsing.delete(id)) expanded.delete(id);
    });
  };

  const toggleFolder = (id: string) => {
    if (expanded.has(id) && !collapsing.has(id)) closeFolder(id);
    else openFolder(id);
  };

  const moveToFolder = (id: string, folderId: string | null) => {
    const intent = bookmarks.moveToFolder(id, folderId);

    if (intent?.parentId) openFolder(intent.parentId);
  };

  const onDragStart = (dnd: DragDropState<BookmarkRow>) => {
    drag = beginBookmarkDrag(drag, dnd.sourceContainer);
  };

  const onDragOver = (dnd: DragDropState<BookmarkRow>) => {
    if (drag === null) return;

    const target = dnd.targetContainer === null ? undefined : rowsById.get(dnd.targetContainer);
    const dragged = rowsById.get(drag.draggedId);
    const rowElement = dnd.targetElement?.closest("[data-bookmark-row]") ?? dnd.targetElement;
    const rect = rowElement?.getBoundingClientRect();

    if (target === undefined || dragged === undefined) return;

    const dropPosition = resolveBookmarkDropPosition({
      pointerY: rect === undefined ? null : pointer.y,
      targetRect: rect ?? { top: 0, height: 0 },
      targetKind: target.kind,
      draggedKind: dragged.kind,
      dragInput: dnd.dragInput,
      fallback: dnd.dropPosition,
    });
    drag = trackBookmarkDragOver(drag, {
      rows: bookmarks.rows,
      pointerY: pointer.y,
      now: performance.now(),
      targetContainer: dnd.targetContainer,
      dropPosition,
      dragInput: dnd.dragInput,
    });
  };

  const releaseRowFocus = () => {
    const active = document.activeElement;

    if (active instanceof HTMLElement && active.closest("[data-bookmark-row]") !== null)
      active.blur();
  };

  const onDragEnd = () => {
    drag = endDrag(drag);
    releaseRowFocus();
  };

  const handleDrop = () => {
    if (drag === null || drag.held) return;

    const intent = resolveBookmarkDrop({
      rows: bookmarks.rows,
      draggedId: drag.draggedId,
      targetId: drag.targetId,
      dropPosition: drag.dropPosition,
    });

    if (intent === null) {
      drag = null;
      return;
    }

    bookmarks.reorder(intent, "drag");
    if (intent.parentId !== null) openFolder(intent.parentId);
    drag = holdDrag(drag, bookmarks.isPendingFor(intent.id));
  };

  const dragDisabled = (id: string) => !canManage || isPhone.current || bookmarks.isPendingFor(id);

  const MOUSE_PRESS_ATTRIBUTE = "data-mouse-press";
  const DRAG_HANDLE_SELECTOR = `[data-bookmark-row]:not([${MOUSE_PRESS_ATTRIBUTE}])`;
  const LIST_DROP_CONTAINER = "bookmarks-list";

  const prepareNativeDrag = (element: HTMLElement) => {
    const controller = new AbortController();
    const { signal } = controller;

    element.addEventListener(
      "pointerdown",
      (event) => element.toggleAttribute(MOUSE_PRESS_ATTRIBUTE, event.pointerType === "mouse"),
      { capture: true, signal },
    );
    element.addEventListener(
      "dragstart",
      (event) => {
        const control = element.querySelector("a[href], button[aria-expanded]");
        const surface = element.firstElementChild;

        element.removeAttribute(MOUSE_PRESS_ATTRIBUTE);
        if (control !== null && surface !== null) {
          setDragPreview({ event, content: control, bounds: surface.getBoundingClientRect() });
        }
      },
      { capture: true, signal },
    );

    return () => controller.abort();
  };

  const rowDrag =
    (row: () => BookmarkRow): Attachment<HTMLElement> =>
    (element) => {
      element.querySelector("a[href]")?.setAttribute("draggable", "false");

      const release = prepareNativeDrag(element);
      const unmark = reorderSource(element);
      const detach = attachDraggable<BookmarkRow>(() => ({
        container: row().id,
        dragData: row(),
        disabled: dragDisabled(row().id),
        handle: DRAG_HANDLE_SELECTOR,
        attributes: { draggingClass: "bookmark-drag-session" },
        callbacks: { onDragStart, onDragEnd },
      }))(element);

      return () => {
        release();
        unmark();
        detach?.();
      };
    };

  const rowDrop = (row: () => BookmarkRow) =>
    attachDroppable(() => ({
      container: row().id,
      disabled: !canManage || isPhone.current || !dragging,
      callbacks: { onDragOver, onDrop: handleDrop },
    }));

  const listDrop = attachDroppable(() => ({
    container: LIST_DROP_CONTAINER,
    disabled: !canManage || isPhone.current || !dragging,
    callbacks: { onDrop: handleDrop },
  }));

  const dragSourceAttribute = (id: string) =>
    drag !== null && drag.draggedId === id && drag.targetId !== null ? "" : undefined;
</script>

{#if showSection}
  <section class={cn("mb-6", className)}>
    {#if showTitle}
      <p class={BOOKMARK_SECTION_TITLE_CLASS}>{m.circles_bookmarks_title()}</p>
    {/if}
    <ul
      class={`flex w-full flex-col gap-1 ${DROP_INDICATOR_RESET_CLASS}`}
      aria-label={m.circles_bookmarks_list_label()}
      data-dragging={dragging ? "" : undefined}
      {@attach listDrop}
    >
      {#each orderedRows as { row, depth } (row.id)}
        {#if row.kind === "folder"}
          <BookmarkFolderRow
            {row}
            {teamId}
            {canManage}
            state={bookmarks}
            expanded={expanded.has(row.id) && !collapsing.has(row.id)}
            nestTarget={drag?.targetId === row.id && drag.dropPosition === "nest"}
            childCount={childrenCount({ rows: bookmarks.rows, folderId: row.id })}
            {actionsVisible}
            onToggle={() => toggleFolder(row.id)}
            data-drag-source={dragSourceAttribute(row.id)}
            {@attach rowDrag(() => row)}
            {@attach rowDrop(() => row)}
            {@attach motion.track(() => row.id)}
          />
        {:else}
          <BookmarkLinkRow
            {row}
            {depth}
            {teamId}
            {canManage}
            state={bookmarks}
            folders={bookmarks.folders}
            surface={bookmarkSurface}
            {actionsVisible}
            onMoveToFolder={moveToFolder}
            data-drag-source={dragSourceAttribute(row.id)}
            {@attach rowDrag(() => row)}
            {@attach rowDrop(() => row)}
            {@attach motion.track(() => row.id)}
          />
        {/if}
      {/each}
      {#if canManage && showAdd}
        <li class={DROP_INDICATOR_RESET_CLASS}>
          <button
            type="button"
            class={BOOKMARK_ADD_ROW_CLASS}
            disabled={bookmarks.atLimit}
            title={bookmarks.atLimit
                ? m.circles_bookmarks_limit_hint({ limit: TEAM_BOOKMARK_LIMIT })
                : undefined}
            onclick={() => openAddBookmarkDialog({ teamId, parentId: null })}
          >
            <span class="flex size-6 shrink-0 items-center justify-center" aria-hidden="true">
              <Plus class="size-3.5" />
            </span>
            <span>{m.circles_bookmarks_add()}</span>
          </button>
        </li>
      {/if}
    </ul>
  </section>
{/if}
