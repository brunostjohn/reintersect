<script lang="ts">
  import type { DragDropState } from "@thisux/sveltednd";
  import type { JSONContent } from "@tiptap/core";
  import type { QueuedMessageItem } from "$lib/components/agents/hooks";
  import type { DragState } from "$lib/dnd/dragState";
  import type { QueueDragData } from "$lib/dnd/queueDraggable";
  import type { ReorderIntent } from "$lib/dnd/sortable";
  import { contentToPlainText } from "@reintersect/tiptap-svelte";
  import { droppable } from "@thisux/sveltednd";
  import { tick } from "svelte";
  import { flip } from "svelte/animate";
  import { beginDrag, endDrag, holdDrag, trackDragOver } from "$lib/dnd/dragState";
  import { queueDraggable } from "$lib/dnd/queueDraggable";
  import { previewOrder, resolveDrop } from "$lib/dnd/sortable";
  import { testIdProps } from "$lib/utils";
  import QueueMessageRow from "./QueueMessageRow.svelte";
  import { queueDragLabel } from "./queueDragLabel";
  import { layoutMove, reveal } from "./queueMotion.svelte";

  const QUEUE_DRAGGING_CLASS = "queue-dragging";

  interface Props {
    items: readonly QueuedMessageItem[];
    showAvatars: boolean;
    turnActive: boolean;
    canSteer: boolean;
    isPendingFor: (id: string) => boolean;
    onRemove: (id: string) => void;
    onSendNow: (id: string) => void;
    onDrop: (intent: ReorderIntent) => void;
  }

  const {
    items,
    showAvatars,
    turnActive,
    canSteer,
    isPendingFor,
    onRemove,
    onSendNow,
    onDrop,
  }: Props = $props();

  let drag = $state.raw<DragState | null>(null);
  let keyboardFocus = $state.raw<HTMLElement | null>(null);
  const orderedItems = $derived(
    drag === null
      ? items
      : previewOrder({
          items,
          draggedId: drag.draggedId,
          targetId: drag.targetId,
          dropPosition: drag.dropPosition,
        }),
  );

  const restoreKeyboardFocus = async () => {
    const element = keyboardFocus;
    keyboardFocus = null;

    if (element === null) return;

    await tick();
    if (element.isConnected) element.focus();
  };

  const settleDrag = (next: DragState | null) => {
    drag = next;
    if (next === null) void restoreKeyboardFocus();
  };

  $effect(() => {
    if (drag === null || !drag.held) return;
    if (isPendingFor(drag.draggedId)) return;

    settleDrag(null);
  });

  const promptText = (content: QueuedMessageItem["content"]) => {
    try {
      return contentToPlainText(content as JSONContent, "agentPrompt");
    } catch {
      return "";
    }
  };

  const onDragStart = (state: DragDropState<QueueDragData>) => {
    drag = beginDrag(drag, state.sourceContainer);
    if (state.dragInput === "keyboard" && document.activeElement instanceof HTMLElement) {
      keyboardFocus = document.activeElement;
    }
  };

  const onDragOver = (state: DragDropState<QueueDragData>) => {
    drag = trackDragOver(drag, {
      targetContainer: state.targetContainer,
      dropPosition: state.dropPosition,
      dragInput: state.dragInput,
    });
  };

  const onDragEnd = () => {
    settleDrag(endDrag(drag));
  };

  const handleDrop = () => {
    if (drag === null || drag.held) return;

    const intent = resolveDrop({
      items,
      draggedId: drag.draggedId,
      targetId: drag.targetId,
      dropPosition: drag.dropPosition,
    });

    if (intent !== null) onDrop(intent);

    settleDrag(intent === null ? null : holdDrag(drag, isPendingFor(intent.id)));
  };
</script>

{#each orderedItems as item (item.id)}
  {@const pending = isPendingFor(item.id)}
  {@const sending = item.status === "Claimed"}
  {@const title = queueDragLabel({
    kind: item.kind,
    text: promptText(item.content),
    attachmentCount: item.attachmentIds.length,
  })}
  <li
    class="group hover:bg-muted/50 rounded-md transition-[background-color,opacity] [&.drop-after]:after:content-none [&.drop-before]:before:content-none [&.queue-dragging]:opacity-40"
    animate:flip={layoutMove()}
    transition:reveal
    {...testIdProps("agentQueuedMessage")}
    use:queueDraggable={{
      container: item.id,
      dragData: { id: item.id, title },
      disabled: pending || sending,
      handle: "[data-drag-handle]",
      keyboard: true,
      attributes: { draggingClass: QUEUE_DRAGGING_CLASS },
      callbacks: { onDragStart, onDragEnd },
    }}
    use:droppable={{
      container: item.id,
      disabled: sending,
      callbacks: { onDragOver, onDrop: handleDrop },
    }}
  >
    <QueueMessageRow
      {item}
      showAvatar={showAvatars}
      {pending}
      {turnActive}
      {canSteer}
      dragLabel={title}
      {onRemove}
      {onSendNow}
    />
  </li>
{/each}
