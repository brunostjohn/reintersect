<script lang="ts">
  import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
  import type { CustomEmojiAliasActions } from "./types";
  import { m } from "@reintersect/copy/messages";
  import CustomEmojiRow from "./CustomEmojiRow.svelte";

  interface Props {
    rows: ReadonlyArray<CustomEmojiRecord>;
    takenNames: ReadonlySet<string>;
    renamingId?: string;
    editingMeaningId?: string;
    addingAliasId?: string;
    aliasActions: CustomEmojiAliasActions;
    isSavingMeaning: (record: CustomEmojiRecord) => boolean;
    onStartRename: (record: CustomEmojiRecord) => void;
    onCancelRename: () => void;
    onRename: (record: CustomEmojiRecord, name: string) => void;
    onStartEditMeaning: (record: CustomEmojiRecord) => void;
    onCancelEditMeaning: () => void;
    onSetMeaning: (record: CustomEmojiRecord, meaning: string | null) => void;
    onRemove: (record: CustomEmojiRecord) => void;
  }

  const {
    rows,
    takenNames,
    renamingId,
    editingMeaningId,
    addingAliasId,
    aliasActions,
    isSavingMeaning,
    onStartRename,
    onCancelRename,
    onRename,
    onStartEditMeaning,
    onCancelEditMeaning,
    onSetMeaning,
    onRemove,
  }: Props = $props();
</script>

<ul class="divide-y divide-border/70" aria-label={m.settings_workspace_emoji_list_label()}>
  {#each rows as row (row.id)}
    <li>
      <CustomEmojiRow
        {row}
        {takenNames}
        renaming={renamingId === row.id}
        editingMeaning={editingMeaningId === row.id}
        addingAlias={addingAliasId === row.id}
        {aliasActions}
        savingMeaning={isSavingMeaning(row)}
        onStartRename={() => onStartRename(row)}
        {onCancelRename}
        onRename={(name) => onRename(row, name)}
        onStartEditMeaning={() => onStartEditMeaning(row)}
        {onCancelEditMeaning}
        onSetMeaning={(meaning) => onSetMeaning(row, meaning)}
        onRemove={() => onRemove(row)}
      />
    </li>
  {/each}
</ul>
