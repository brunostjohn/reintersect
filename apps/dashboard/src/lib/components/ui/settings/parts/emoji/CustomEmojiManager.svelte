<script lang="ts">
  import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
  import type { CustomEmojiAliasActions, CustomEmojiScope } from "./types";
  import Plus from "@lucide/svelte/icons/plus";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { mutators } from "@reintersect/zero";
  import { Array } from "effect";
  import { useZeroMutation } from "$lib/components/zero";
  import { useCustomEmojiStore } from "$lib/customEmoji";
  import AddCustomEmojiDialog from "./AddCustomEmojiDialog.svelte";
  import CustomEmojiList from "./CustomEmojiList.svelte";
  import CustomEmojiSkeletonRows from "./CustomEmojiSkeletonRows.svelte";
  import RemoveCustomEmojiDialog from "./RemoveCustomEmojiDialog.svelte";

  interface Props {
    emojiScope: CustomEmojiScope;
  }

  const { emojiScope }: Props = $props();

  const store = useCustomEmojiStore();
  const renameEmoji = useZeroMutation(() => ({
    mutator: mutators.customEmoji.rename,
    errorMessage: m.settings_workspace_emoji_rename_failed(),
  }));
  const setEmojiMeaning = useZeroMutation(() => ({
    mutator: mutators.customEmoji.setMeaning,
    errorMessage: m.settings_workspace_emoji_meaning_save_failed(),
    key: ({ id }) => id,
  }));
  const removeEmoji = useZeroMutation(() => ({
    mutator: mutators.customEmoji.remove,
    errorMessage: m.settings_workspace_emoji_remove_failed(),
  }));
  const addEmojiAlias = useZeroMutation(() => ({
    mutator: mutators.customEmoji.addAlias,
    errorMessage: m.settings_workspace_emoji_alias_add_failed(),
    key: ({ id }) => id,
  }));
  const removeEmojiAlias = useZeroMutation(() => ({
    mutator: mutators.customEmoji.removeAlias,
    errorMessage: m.settings_workspace_emoji_alias_remove_failed(),
    key: ({ id }) => id,
  }));

  let addOpen = $state(false);
  let removeOpen = $state(false);
  let removeTarget = $state<CustomEmojiRecord>();
  let renamingId = $state<string>();
  let editingMeaningId = $state<string>();
  let addingAliasId = $state<string>();

  const rows = $derived(store.forTeam(emojiScope.kind === "circle" ? emojiScope.teamId : null));
  const takenNames = $derived(
    new Set(
      Array.flatMap(
        Array.filter(store.all, (record) => record.deletedAt === null),
        (record: CustomEmojiRecord) => [record.name, ...record.aliases],
      ),
    ),
  );
  const waitingForRows = $derived(store.loading && rows.length === 0);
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
  <AddCustomEmojiDialog {emojiScope} {takenNames} onOpenChange={(open) => (addOpen = open)} />
{/if}

<RemoveCustomEmojiDialog
  bind:open={removeOpen}
  name={removeTarget?.name ?? ""}
  onConfirm={confirmRemove}
/>

<div class="divide-y divide-border/70 overflow-hidden rounded-xl border border-muted-foreground/20">
  {#if store.error && rows.length === 0}
    <div class="flex min-h-48 flex-col items-center justify-center gap-1.5 px-6 text-center">
      <p class="text-sm font-medium" role="alert">{m.settings_workspace_emoji_load_failed()}</p>
      <button
        type="button"
        class="rounded-sm text-[13px] font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={() => store.refetch()}
      >
        {m.common_actions_try_again()}
      </button>
    </div>
  {:else if waitingForRows}
    <CustomEmojiSkeletonRows />
  {:else}
    {#if canAdd}
      <button
        type="button"
        class="group flex w-full items-center gap-3 px-4 py-3 text-left text-[13px] text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground focus-visible:bg-accent/40 focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
        onclick={() => (addOpen = true)}
      >
        <span
          class="flex size-10 shrink-0 items-center justify-center rounded-md border border-dashed border-muted-foreground/30 transition-colors group-hover:border-foreground/40"
        >
          <Plus class="size-4" />
        </span>
        {m.common_actions_add_emoji()}
      </button>
    {/if}

    {#if rows.length > 0}
      <CustomEmojiList
        {rows}
        {takenNames}
        {renamingId}
        {editingMeaningId}
        {addingAliasId}
        {aliasActions}
        isSavingMeaning={(record) => setEmojiMeaning.isPendingFor(record.id)}
        onStartRename={startRename}
        onCancelRename={() => (renamingId = undefined)}
        onRename={rename}
        onStartEditMeaning={startEditMeaning}
        onCancelEditMeaning={() => (editingMeaningId = undefined)}
        onSetMeaning={setMeaning}
        onRemove={requestRemove}
      />
    {:else if !canAdd}
      <p class="flex min-h-16 items-center px-4 text-[13px] text-muted-foreground sm:px-5">
        {m.settings_workspace_emoji_empty()}
      </p>
    {/if}
  {/if}
</div>
