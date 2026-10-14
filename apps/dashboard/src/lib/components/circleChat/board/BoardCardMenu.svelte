<script lang="ts">
  import type { BoardColumn } from "./boardColumns";
  import PanelRightOpen from "@lucide/svelte/icons/panel-right-open";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import PhaseGlyph from "$lib/components/circleChat/primitives/PhaseGlyph.svelte";
  import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";

  interface Props {
    targets: ReadonlyArray<BoardColumn>;
    onopen: () => void;
    onmove: (column: BoardColumn) => void;
  }

  const { targets, onopen, onmove }: Props = $props();
</script>

<DropdownContextMenu.Content
  mobileAccessibleLabel={m.common_a11y_conversation_actions()}
  class="max-w-72"
>
  <DropdownContextMenu.Item closeOnSelect onSelect={onopen}>
    <PanelRightOpen class="mr-2 size-4" />
    {m.circle_chat_stream_action_open_conversation()}
  </DropdownContextMenu.Item>

  {#if targets.length > 0}
    <DropdownContextMenu.Separator />

    <DropdownContextMenu.Group>
      <DropdownContextMenu.GroupHeading>
        {m.circle_chat_views_board_move_to()}
      </DropdownContextMenu.GroupHeading>
      {#each targets as column (column.key)}
        {@const label = column.label ?? phaseLabel(column.phase)}
        <DropdownContextMenu.Item closeOnSelect onSelect={() => onmove(column)}>
          <PhaseGlyph phase={column.phase} class="mr-2 size-4" />
          <span class="min-w-0 truncate" title={label}>{label}</span>
        </DropdownContextMenu.Item>
      {/each}
    </DropdownContextMenu.Group>
  {/if}
</DropdownContextMenu.Content>
