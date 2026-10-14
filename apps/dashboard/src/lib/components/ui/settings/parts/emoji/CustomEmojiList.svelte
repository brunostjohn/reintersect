<script module lang="ts">
  const EMOJI_ROW_PX = 64;
  const LIST_TTL = "5m";
</script>

<script lang="ts">
  import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
  import type { CustomEmojiPageRow } from "@reintersect/zero";
  import type {
    GetPageQuery,
    GetSingleQuery,
    ZeroVirtualListController,
  } from "$lib/components/zero";
  import type { CustomEmojiAliasActions, CustomEmojiStartRow } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { CUSTOM_EMOJI_PAGE_SIZE, getCustomEmojiPageQuery, queries } from "@reintersect/zero";
  import { Array, Predicate } from "effect";
  import { ZeroVirtualList } from "$lib/components/zero";
  import { useCustomEmojiStore } from "$lib/customEmoji";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import CustomEmojiRow from "./CustomEmojiRow.svelte";
  import CustomEmojiSkeletonRows from "./CustomEmojiSkeletonRows.svelte";
  import { customEmojiPageOrder, toCustomEmojiRecord } from "./customEmojiPageRecord";

  interface Props {
    teamId: string | null;
    canAdd: boolean;
    controller?: ZeroVirtualListController<CustomEmojiPageRow, CustomEmojiStartRow>;
    renamingId?: string;
    editingMeaningId?: string;
    addingAliasId?: string;
    aliasActions: CustomEmojiAliasActions;
    isSavingMeaning: (record: CustomEmojiRecord) => boolean;
    onAdd: () => void;
    onStartRename: (record: CustomEmojiRecord) => void;
    onCancelRename: () => void;
    onRename: (record: CustomEmojiRecord, name: string) => void;
    onStartEditMeaning: (record: CustomEmojiRecord) => void;
    onCancelEditMeaning: () => void;
    onSetMeaning: (record: CustomEmojiRecord, meaning: string | null) => void;
    onRemove: (record: CustomEmojiRecord) => void;
  }

  let {
    teamId,
    canAdd,
    controller = $bindable(),
    renamingId,
    editingMeaningId,
    addingAliasId,
    aliasActions,
    isSavingMeaning,
    onAdd,
    onStartRename,
    onCancelRename,
    onRename,
    onStartEditMeaning,
    onCancelEditMeaning,
    onSetMeaning,
    onRemove,
  }: Props = $props();

  const appShell = useAppShellContext();
  const store = useCustomEmojiStore();

  let retryEpoch = $state(0);

  const hasRows = $derived((controller?.loadedRows.length ?? 0) > 0);
  const settled = $derived(
    hasRows || (controller?.complete === true && controller.error === undefined),
  );
  const showAdd = $derived(canAdd && settled);
  const framed = $derived(hasRows || showAdd);
  const pinned = $derived(
    Array.filter([renamingId, editingMeaningId, addingAliasId], Predicate.isNotUndefined),
  );

  const getPageQuery: GetPageQuery<CustomEmojiPageRow, CustomEmojiStartRow> = ({
    limit,
    start,
    dir,
  }) => ({
    query: getCustomEmojiPageQuery({ teamId, dir, limit, start }),
    options: { ttl: LIST_TTL },
  });

  const getSingleQuery: GetSingleQuery<CustomEmojiPageRow> = ({ id }) => ({
    query: queries.customEmoji.row({ teamId, id }),
    options: { ttl: LIST_TTL },
  });
</script>

<div class={[framed && "overflow-clip rounded-xl border border-muted-foreground/20"]}>
  {#if showAdd}
    <button
      type="button"
      class="group flex w-full items-center gap-3 px-4 py-3 text-left text-[13px] text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground focus-visible:bg-accent/40 focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
      onclick={onAdd}
    >
      <span
        class="flex size-10 shrink-0 items-center justify-center rounded-md border border-dashed border-muted-foreground/30 transition-colors group-hover:border-foreground/40"
      >
        <Plus class="size-4" />
      </span>
      {m.common_actions_add_emoji()}
    </button>
  {/if}

  <!-- biome-ignore lint/a11y/useAriaPropsSupportedByRole: the label applies once loaded rows make this a list -->
  <div
    role={hasRows ? "list" : undefined}
    aria-label={hasRows ? m.settings_workspace_emoji_list_label() : undefined}
  >
    <ZeroVirtualList
      bind:controller
      getScrollElement={() => appShell.mainContent}
      historyKey={`settings-emoji-${teamId ?? "workspace"}`}
      listContextParams={{ teamId, retryEpoch }}
      listDir="forward"
      {getPageQuery}
      {getSingleQuery}
      toStartRow={({ id, createdAt }) => ({ id, createdAt })}
      getRowKey={({ id }) => id}
      compareRows={customEmojiPageOrder}
      pinnedRowKeys={pinned}
      pageSize={CUSTOM_EMOJI_PAGE_SIZE}
      itemSize={EMOJI_ROW_PX}
    >
      {#snippet children(row, _index, previousRow)}
        {@const record = toCustomEmojiRecord(row, store.imageResolver)}
        <!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the list and its rows -->
        <div role="listitem" class="relative">
          {#if previousRow !== undefined || showAdd}
            <span class="absolute inset-x-0 top-0 h-px bg-border/70" aria-hidden="true"></span>
          {/if}
          <CustomEmojiRow
            row={record}
            addedBy={row.addedByMember?.user}
            renaming={renamingId === record.id}
            editingMeaning={editingMeaningId === record.id}
            addingAlias={addingAliasId === record.id}
            {aliasActions}
            savingMeaning={isSavingMeaning(record)}
            onStartRename={() => onStartRename(record)}
            {onCancelRename}
            onRename={(name) => onRename(record, name)}
            onStartEditMeaning={() => onStartEditMeaning(record)}
            {onCancelEditMeaning}
            onSetMeaning={(meaning) => onSetMeaning(record, meaning)}
            onRemove={() => onRemove(record)}
          />
        </div>
      {/snippet}

      {#snippet listSkeleton()}
        <CustomEmojiSkeletonRows framed={!framed} />
      {/snippet}

      {#snippet edgeIndicator()}
        <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
      {/snippet}

      {#snippet error()}
        <div
          class={[
            "flex min-h-48 flex-col items-center justify-center gap-1.5 px-6 text-center",
            framed
              ? "border-t border-border/70"
              : "rounded-xl border border-muted-foreground/20",
          ]}
        >
          <p class="text-sm font-medium" role="alert">{m.settings_workspace_emoji_load_failed()}</p>
          <button
            type="button"
            class="rounded-sm text-[13px] font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onclick={() => (retryEpoch += 1)}
          >
            {m.common_actions_try_again()}
          </button>
        </div>
      {/snippet}

      {#snippet empty()}
        {#if !canAdd}
          <p
            class="flex min-h-16 items-center rounded-xl border border-muted-foreground/20 px-4 text-[13px] text-muted-foreground sm:px-5"
          >
            {m.settings_workspace_emoji_empty()}
          </p>
        {/if}
      {/snippet}
    </ZeroVirtualList>
  </div>
</div>
