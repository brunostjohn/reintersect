<script lang="ts">
  import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
  import type { CustomEmojiPageRow } from "@reintersect/zero";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { CustomEmojiAliasActions, CustomEmojiScope, CustomEmojiStartRow } from "./types";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { mutators } from "@reintersect/zero";
  import { useZeroMutation } from "$lib/components/zero";
  import { useCustomEmojiStore } from "$lib/customEmoji";
  import AddCustomEmojiDialog from "./AddCustomEmojiDialog.svelte";
  import CustomEmojiList from "./CustomEmojiList.svelte";
  import RemoveCustomEmojiDialog from "./RemoveCustomEmojiDialog.svelte";

  interface Props {
    emojiScope: CustomEmojiScope;
  }

  const { emojiScope }: Props = $props();

  const store = useCustomEmojiStore();

  let controller = $state.raw<ZeroVirtualListController<CustomEmojiPageRow, CustomEmojiStartRow>>();
  let addOpen = $state(false);
  let removeOpen = $state(false);
  let removeTarget = $state<CustomEmojiRecord>();
  let renamingId = $state<string>();
  let editingMeaningId = $state<string>();
  let addingAliasId = $state<string>();

  const refreshRow = ({ id }: { readonly id: string }) => controller?.refresh(id);

  const renameEmoji = useZeroMutation(() => ({
    mutator: mutators.customEmoji.rename,
    errorMessage: m.settings_workspace_emoji_rename_failed(),
    onSuccess: refreshRow,
    onServerFailure: (_failure, args) => refreshRow(args),
  }));
  const setEmojiMeaning = useZeroMutation(() => ({
    mutator: mutators.customEmoji.setMeaning,
    errorMessage: m.settings_workspace_emoji_meaning_save_failed(),
    key: ({ id }) => id,
    onSuccess: refreshRow,
    onServerFailure: (_failure, args) => refreshRow(args),
  }));
  const removeEmoji = useZeroMutation(() => ({
    mutator: mutators.customEmoji.remove,
    errorMessage: m.settings_workspace_emoji_remove_failed(),
    onSuccess: ({ id }) => controller?.remove([id]),
    onServerFailure: (_failure, { id }) => controller?.refresh(id, { allowInsert: true }),
  }));
  const addEmojiAlias = useZeroMutation(() => ({
    mutator: mutators.customEmoji.addAlias,
    errorMessage: m.settings_workspace_emoji_alias_add_failed(),
    key: ({ id }) => id,
    onSuccess: refreshRow,
    onServerFailure: (_failure, args) => refreshRow(args),
  }));
  const removeEmojiAlias = useZeroMutation(() => ({
    mutator: mutators.customEmoji.removeAlias,
    errorMessage: m.settings_workspace_emoji_alias_remove_failed(),
    key: ({ id }) => id,
    onSuccess: refreshRow,
    onServerFailure: (_failure, args) => refreshRow(args),
  }));

  const teamId = $derived(emojiScope.kind === "circle" ? emojiScope.teamId : null);
  const canAdd = $derived(
    emojiScope.kind === "workspace" || store.circleById(emojiScope.teamId) !== undefined,
  );

  const requestRemove = (record: CustomEmojiRecord) => {
    renamingId = undefined;
    editingMeaningId = undefined;
    addingAliasId = undefined;
    removeTarget = record;
    removeOpen = true;
  };

  const confirmRemove = () => {
    if (removeTarget) void removeEmoji.mutate({ id: removeTarget.id });
    removeOpen = false;
  };

  const rename = (record: CustomEmojiRecord, name: string) => {
    renamingId = undefined;
    void renameEmoji.mutate({ id: record.id, name });
  };

  const startRename = (record: CustomEmojiRecord) => {
    editingMeaningId = undefined;
    addingAliasId = undefined;
    renamingId = record.id;
  };

  const startEditMeaning = (record: CustomEmojiRecord) => {
    renamingId = undefined;
    addingAliasId = undefined;
    editingMeaningId = record.id;
  };

  const setMeaning = (record: CustomEmojiRecord, meaning: string | null) => {
    editingMeaningId = undefined;
    void setEmojiMeaning.mutate({ id: record.id, meaning });
  };

  const aliasActions: CustomEmojiAliasActions = {
    onStartAddAlias: (record) => {
      renamingId = undefined;
      editingMeaningId = undefined;
      addingAliasId = record.id;
    },
    onCancelAddAlias: () => {
      addingAliasId = undefined;
    },
    onAddAlias: (record, name) => {
      addingAliasId = undefined;
      void addEmojiAlias.mutate({ id: record.id, aliasId: createId(), name });
    },
    onRemoveAlias: (record, name) => {
      void removeEmojiAlias.mutate({ id: record.id, name });
    },
  };
</script>

{#if addOpen}
  <AddCustomEmojiDialog
    {emojiScope}
    onCreated={(id) => controller?.refresh(id, { allowInsert: true })}
    onOpenChange={(open) => (addOpen = open)}
  />
{/if}

<RemoveCustomEmojiDialog
  bind:open={removeOpen}
  name={removeTarget?.name ?? ""}
  onConfirm={confirmRemove}
/>

<CustomEmojiList
  bind:controller
  {teamId}
  {canAdd}
  {renamingId}
  {editingMeaningId}
  {addingAliasId}
  {aliasActions}
  isSavingMeaning={(record) => setEmojiMeaning.isPendingFor(record.id)}
  onAdd={() => (addOpen = true)}
  onStartRename={startRename}
  onCancelRename={() => (renamingId = undefined)}
  onRename={rename}
  onStartEditMeaning={startEditMeaning}
  onCancelEditMeaning={() => (editingMeaningId = undefined)}
  onSetMeaning={setMeaning}
  onRemove={requestRemove}
/>
