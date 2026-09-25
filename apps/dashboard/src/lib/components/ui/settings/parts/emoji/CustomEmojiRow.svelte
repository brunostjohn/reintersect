<script lang="ts">
  import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
  import Copy from "@lucide/svelte/icons/copy";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import MessageSquareText from "@lucide/svelte/icons/message-square-text";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Trash from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { isStandardEmojiShortcode } from "@reintersect/tiptap/isomorphic/emoji";
  import { Badge, Button, copyTextToClipboard, Dropdown, Timestamp } from "@reintersect/ui";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { queries } from "@reintersect/zero";
  import { Option } from "effect";
  import { toast } from "svelte-sonner";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCustomEmojiStore } from "$lib/customEmoji";
  import CustomEmojiMeaningEditor from "./CustomEmojiMeaningEditor.svelte";
  import {
    CUSTOM_EMOJI_NAME_ISSUE_COPY,
    normalizeCustomEmojiName,
    validateCustomEmojiName,
  } from "./customEmojiName";

  interface Props {
    row: CustomEmojiRecord;
    renaming: boolean;
    editingMeaning: boolean;
    savingMeaning: boolean;
    takenNames: ReadonlySet<string>;
    onStartRename: () => void;
    onCancelRename: () => void;
    onRename: (name: string) => void;
    onStartEditMeaning: () => void;
    onCancelEditMeaning: () => void;
    onSetMeaning: (meaning: string | null) => void;
    onRemove: () => void;
  }

  const {
    row,
    renaming,
    editingMeaning,
    savingMeaning,
    takenNames,
    onStartRename,
    onCancelRename,
    onRename,
    onStartEditMeaning,
    onCancelEditMeaning,
    onSetMeaning,
    onRemove,
  }: Props = $props();

  const store = useCustomEmojiStore();
  const addedByQuery = useZeroQuery(() =>
    row.addedByMemberId === null
      ? undefined
      : queries.people.person({ memberId: row.addedByMemberId }),
  );

  let draft = $state("");
  let pendingEdit = $state<"rename" | "meaning">();

  const manageable = $derived(store.canManage(row));
  const shortcode = $derived(`:${row.name}:`);
  const addedBy = $derived(addedByQuery.current?.user);
  const addedByName = $derived(userDisplayName(addedBy, ""));
  const draftChanged = $derived(normalizeCustomEmojiName(draft) !== row.name);
  const draftIssue = $derived(
    draftChanged
      ? validateCustomEmojiName({ name: draft, takenNames, isReserved: isStandardEmojiShortcode })
      : Option.none(),
  );
  const issueId = $derived(`custom-emoji-rename-${row.id}`);

  const startRename = () => {
    draft = row.name;
    onStartRename();
  };

  const requestRename = () => {
    pendingEdit = "rename";
  };

  const requestEditMeaning = () => {
    pendingEdit = "meaning";
  };

  const handleMenuCloseAutoFocus = (event: Event) => {
    if (pendingEdit === undefined && !renaming && !editingMeaning) return;

    event.preventDefault();
    if (pendingEdit === "rename") startRename();
    if (pendingEdit === "meaning") onStartEditMeaning();
    pendingEdit = undefined;
  };

  const save = () => {
    if (!draftChanged) {
      onCancelRename();
      return;
    }
    if (Option.isSome(draftIssue)) return;

    onRename(normalizeCustomEmojiName(draft));
  };

  const handleRenameKeydown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      save();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancelRename();
    }
  };

  const focusOnMount = (node: HTMLElement) => {
    node.focus();
  };

  const copyShortcode = () => {
    void copyTextToClipboard(shortcode).then(
      () => toast.success(m.common_status_copied()),
      () => toast.error(m.settings_workspace_emoji_copy_failed()),
    );
  };
</script>

<div class="flex items-center gap-3 px-4 py-3 sm:px-5">
  <span class="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted/50 p-1">
    <CustomEmojiImage
      src={row.src}
      srcset={row.srcset}
      sizes="32px"
      name={row.name}
      style="--emoji-size: 32px"
    />
  </span>

  <div class="min-w-0 flex-1">
    <div class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
      {#if renaming}
        <span class="max-w-full shrink-0 font-mono text-[13px] text-foreground">
          :<input
            bind:value={draft}
            aria-label={m.settings_workspace_emoji_rename_input_label({ shortcode })}
            aria-invalid={Option.isSome(draftIssue)}
            aria-describedby={Option.isSome(draftIssue) ? issueId : undefined}
            class="min-w-[1ch] max-w-[33ch] border-0 bg-transparent p-0 leading-[inherit] text-foreground caret-foreground shadow-none outline-none ring-0 [field-sizing:content] focus:outline-none focus-visible:ring-0"
            autocapitalize="none"
            autocomplete="off"
            spellcheck={false}
            maxlength={32}
            size={Math.max(draft.length, 1)}
            onkeydown={handleRenameKeydown}
            onblur={onCancelRename}
            {@attach focusOnMount}
          >:
        </span>
      {:else if manageable}
        <button
          type="button"
          title={m.common_actions_rename()}
          class="max-w-full shrink-0 truncate rounded-sm font-mono text-[13px] text-foreground transition-colors hover:text-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={startRename}
        >
          {shortcode}
        </button>
      {:else}
        <p class="shrink-0 truncate font-mono text-[13px] text-foreground">{shortcode}</p>
      {/if}

      {#if editingMeaning}
        <CustomEmojiMeaningEditor
          initialMeaning={row.meaning}
          caption={row.caption}
          {shortcode}
          onSave={onSetMeaning}
          onCancel={onCancelEditMeaning}
        />
      {:else if row.meaning !== null && manageable}
        <button
          type="button"
          title={m.settings_workspace_emoji_edit_meaning()}
          class="min-w-0 max-w-full truncate rounded-sm text-left text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-busy:opacity-60"
          aria-busy={savingMeaning}
          onclick={onStartEditMeaning}
        >
          {row.meaning}
        </button>
      {:else if row.meaning !== null}
        <p class="min-w-0 truncate text-[13px] text-muted-foreground">{row.meaning}</p>
      {/if}
    </div>
    {#if renaming && Option.isSome(draftIssue)}
      <p id={issueId} class="mt-1 text-[13px] text-destructive" role="alert">
        {CUSTOM_EMOJI_NAME_ISSUE_COPY[draftIssue.value]}
      </p>
    {/if}

    <div class="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      {#if row.addedByMemberId !== null}
        <span class="shrink-0">{m.common_labels_added_by()}</span>
        <AvatarWrapper
          sizes="16px"
          memberId={row.addedByMemberId}
          user={addedBy ?? null}
          class="size-4 shrink-0"
        />
        {#if addedByName}
          <span class="min-w-0 truncate text-foreground/80">{addedByName}</span>
        {/if}
        <span class="shrink-0" aria-hidden="true">·</span>
      {/if}
      <Timestamp
        time={row.createdAt}
        size="xs"
        live={false}
        class="shrink-0 whitespace-nowrap tabular-nums"
      />
      {#if row.animated}
        <Badge variant="outline" class="ml-0.5 shrink-0 px-1.5 py-0 text-[11px] font-medium">
          {m.settings_workspace_emoji_animated()}
        </Badge>
      {/if}
    </div>
  </div>

  <Dropdown.Root>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          class="size-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
          aria-label={m.settings_workspace_emoji_options_label({ shortcode })}
        >
          <Ellipsis class="size-4" />
        </Button>
      {/snippet}
    </Dropdown.Trigger>
    <Dropdown.Content align="end" onCloseAutoFocus={handleMenuCloseAutoFocus}>
      <Dropdown.Item class="gap-2" onSelect={copyShortcode}>
        <Copy />
        {m.common_actions_copy_shortcode({ shortcode })}
      </Dropdown.Item>
      {#if manageable}
        <Dropdown.Item class="gap-2" onSelect={requestRename}>
          <Pencil />
          {m.common_actions_rename()}
        </Dropdown.Item>
        <Dropdown.Item class="gap-2" onSelect={requestEditMeaning}>
          <MessageSquareText />
          {m.settings_workspace_emoji_edit_meaning()}
        </Dropdown.Item>
        <Dropdown.Separator />
        <Dropdown.Item
          class="gap-2 text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive dark:text-red-400 dark:data-[highlighted]:text-red-400"
          onSelect={onRemove}
        >
          <Trash />
          {m.common_actions_remove()}
        </Dropdown.Item>
      {/if}
    </Dropdown.Content>
  </Dropdown.Root>
</div>
