<script lang="ts">
  import type { EmojiPick } from "$lib/customEmoji";
  import type { BookmarkFormField } from "./bookmarkDialogForm";
  import type { BookmarkDialogMode } from "./bookmarkDialogState.svelte";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import {
    parseWebReferenceUrl,
    TEAM_BOOKMARK_LIMIT,
    TEAM_BOOKMARK_NAME_MAX_LENGTH,
  } from "@reintersect/effect/schema";
  import { useExternalReferenceAdapter } from "@reintersect/tiptap-svelte";
  import { Input, Label, Popover, ResponsiveDialog, Select, useIsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Match, Option } from "effect";
  import { generateKeyBetween } from "jittered-fractional-indexing";
  import { untrack } from "svelte";
  import WorkspaceEmojiPicker from "$lib/components/ui/WorkspaceEmojiPicker.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { reactionKeyForPick } from "$lib/customEmoji";
  import BookmarkIcon from "./BookmarkIcon.svelte";
  import {
    bookmarkDialogCopy,
    bookmarkFormKind,
    folderIdForChoice,
    initialBookmarkForm,
    NEW_FOLDER_CHOICE,
    NO_FOLDER_CHOICE,
    nextBookmarkName,
    parseBookmarkLink,
    suggestBookmarkName,
    validateBookmarkForm,
  } from "./bookmarkDialogForm";
  import { bookmarkWebRef, webDetailsOf } from "./bookmarkFavicons";
  import { useCircleBookmarks } from "./useCircleBookmarks.svelte";

  interface Props {
    teamId: string;
    mode: BookmarkDialogMode;
    onDone: () => void;
  }

  const { teamId, mode, onDone }: Props = $props();

  const isPhone = useIsPhone();
  const bookmarks = useCircleBookmarks(() => ({ teamId }));
  const referenceAdapter = useExternalReferenceAdapter();

  // svelte-ignore state_referenced_locally
  const initial = initialBookmarkForm(mode);
  const kind = $derived(bookmarkFormKind(mode));
  const copy = $derived(bookmarkDialogCopy(mode));
  const isAdding = $derived(mode.kind !== "edit");

  let link = $state(initial.link);
  let name = $state(initial.name);
  let emoji = $state(initial.emoji);
  let folderChoice = $state(initial.folderChoice);
  let newFolderName = $state("");
  let emojiOpen = $state(false);
  let attempted = $state(false);
  let submitted = $state(false);
  let lastSuggestion = $state("");
  let blurredWebRef = $state<string | null>(null);

  const linkHref = $derived(Option.getOrNull(parseBookmarkLink(link)));
  const crawledResource = useZeroQuery(() =>
    blurredWebRef === null
      ? undefined
      : queries.connectorResources.byRef({ provider: "Web", externalRef: blurredWebRef, url: "" }),
  );
  const crawledTitle = $derived.by(() => {
    const resource = crawledResource.current;

    if (resource === undefined) return "";

    return Option.exists(webDetailsOf(resource), ({ crawlStatus }) => crawlStatus === "ready")
      ? resource.title.trim()
      : "";
  });
  const slotsNeeded = $derived(folderChoice === NEW_FOLDER_CHOICE ? 2 : 1);
  const limitReached = $derived(
    isAdding && bookmarks.count + (kind === "link" ? slotsNeeded : 1) > TEAM_BOOKMARK_LIMIT,
  );
  const folderLabel = $derived(
    bookmarks.folders.find((folder) => folder.id === folderChoice)?.name ??
      (folderChoice === NEW_FOLDER_CHOICE
        ? m.circles_bookmarks_new_folder_option()
        : m.circles_bookmarks_no_folder()),
  );

  const validation = $derived(
    validateBookmarkForm({ mode: mode.kind, kind, link, name, folderChoice, newFolderName }),
  );
  const formError = $derived(attempted ? Option.getOrNull(validation) : null);

  const suggestName = (title: string) => {
    const next = nextBookmarkName({ current: name, lastSuggestion, title });

    if (next === name) return;

    name = next;
    lastSuggestion = next;
  };

  const bindCrawledTitle = () => {
    const href = linkHref;
    const webRef = Option.getOrNull(Option.flatMap(Option.fromNullable(href), bookmarkWebRef));

    if (href === null || webRef === null || webRef === blurredWebRef) return;

    blurredWebRef = webRef;

    const target = parseWebReferenceUrl(href);

    if (referenceAdapter && target) void referenceAdapter.resolve(target).catch(() => undefined);
  };

  const prefillName = () => {
    suggestName(Option.getOrElse(suggestBookmarkName(link), () => ""));
    bindCrawledTitle();
  };

  $effect(() => {
    const title = crawledTitle;

    if (title !== "") untrack(() => suggestName(title));
  });

  const pickEmoji = (pick: EmojiPick) => {
    emoji = reactionKeyForPick(pick);
    emojiOpen = false;
  };

  const submit = () => {
    attempted = true;

    if (submitted || limitReached) return;
    if (Option.isSome(validation)) return;

    submitted = true;

    const values = { name: name.trim(), href: kind === "link" ? linkHref : null, emoji };
    const parentId = folderIdForChoice(folderChoice);

    Match.value(mode).pipe(
      Match.discriminatorsExhaustive("kind")({
        add: () => {
          if (folderChoice === NEW_FOLDER_CHOICE) {
            bookmarks.addFolderWithLink({
              folderName: newFolderName.trim(),
              folderEmoji: null,
              link: values,
            });
            return;
          }

          bookmarks.add({ ...values, parentId, kind: "link" });
        },
        newFolder: ({ bookmarkId }) => {
          const folderId = bookmarks.add({ ...values, parentId: null, kind: "folder", href: null });

          if (bookmarkId) {
            bookmarks.reorder(
              {
                id: bookmarkId,
                parentId: folderId,
                position: generateKeyBetween(null, null),
                beforeId: null,
                afterId: null,
              },
              "menu",
            );
          }
        },
        edit: ({ bookmark }) => {
          bookmarks.update({ ...values, id: bookmark.id });

          if (kind === "link" && folderChoice !== initial.folderChoice)
            bookmarks.moveToFolder(bookmark.id, parentId);
        },
      }),
    );

    onDone();
  };

  const submitOnEnter = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.isComposing) return;

    event.preventDefault();
    submit();
  };

  const submitLinkOnEnter = (event: KeyboardEvent) => {
    if (event.key === "Enter") prefillName();

    submitOnEnter(event);
  };
</script>

<div class="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pb-1">
  {#if kind === "link"}
    <div class="flex flex-col gap-2">
      <Label for="bookmark-link">{m.circles_bookmarks_link_label()}</Label>
      <Input
        id="bookmark-link"
        type="url"
        inputmode="url"
        placeholder="https://"
        autocomplete="off"
        autofocus={isAdding}
        bind:value={link}
        onblur={prefillName}
        onkeydown={submitLinkOnEnter}
        aria-invalid={formError?.field === "link"}
        aria-describedby={formError?.field === "link" ? "bookmark-link-error" : undefined}
      />
      {@render fieldError("link", "bookmark-link-error")}
    </div>
  {/if}

  <div class="flex flex-col gap-2">
    <Label for="bookmark-name">{m.common_forms_name()}</Label>
    <Input
      id="bookmark-name"
      placeholder={m.common_forms_name()}
      maxlength={TEAM_BOOKMARK_NAME_MAX_LENGTH}
      bind:value={name}
      onkeydown={submitOnEnter}
      aria-invalid={formError?.field === "name"}
      aria-describedby={formError?.field === "name" ? "bookmark-name-error" : undefined}
    />
    {@render fieldError("name", "bookmark-name-error")}
  </div>

  <div class="flex flex-col gap-2">
    <Label for="bookmark-emoji">
      {m.common_labels_emoji()}
      <span class="font-normal text-muted-foreground">{m.circles_bookmarks_optional()}</span>
    </Label>
    <div class="flex items-center gap-3">
      <Popover.Root bind:open={emojiOpen}>
        <Popover.Trigger
          id="bookmark-emoji"
          class="flex size-10 shrink-0 items-center justify-center rounded-md border border-input bg-background transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          aria-label={m.circles_bookmarks_choose_emoji_label()}
        >
          {#if emoji}
            <BookmarkIcon {emoji} {kind} class="size-5" />
          {:else}
            <SmilePlus class="size-4 text-muted-foreground" />
          {/if}
        </Popover.Trigger>
        <Popover.Content class="w-fit max-w-[calc(100vw-2rem)] p-0" align="start">
          <WorkspaceEmojiPicker
            surface="reaction"
            {teamId}
            fullWidth={isPhone.current}
            onPick={pickEmoji}
          />
        </Popover.Content>
      </Popover.Root>
      {#if emoji}
        <button
          type="button"
          class="rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={() => (emoji = null)}
        >
          {m.common_actions_clear()}
        </button>
      {/if}
    </div>
    {#if kind === "link"}
      <p class="text-[13px] text-muted-foreground">{m.circles_bookmarks_emoji_hint()}</p>
    {/if}
  </div>

  {#if kind === "link"}
    <div class="flex flex-col gap-2">
      <Label for="bookmark-folder">{m.circles_bookmarks_folder_field_label()}</Label>
      <Select.Root
        type="single"
        value={folderChoice}
        onValueChange={(value) => (folderChoice = value)}
      >
        <Select.Trigger id="bookmark-folder" class="h-10 rounded-md">{folderLabel}</Select.Trigger>
        <Select.Content>
          <Select.Item
            value={NO_FOLDER_CHOICE}
            label={m.circles_bookmarks_no_folder()}
            aria-label={m.circles_bookmarks_no_folder()}
          />
          {#each bookmarks.folders as folder (folder.id)}
            <Select.Item value={folder.id} label={folder.name} />
          {/each}
          {#if mode.kind === "add"}
            <Select.Item
              value={NEW_FOLDER_CHOICE}
              label={m.circles_bookmarks_new_folder_option()}
            />
          {/if}
        </Select.Content>
      </Select.Root>
      {#if folderChoice === NEW_FOLDER_CHOICE}
        <Label for="bookmark-new-folder" class="sr-only"
          >{m.circles_bookmarks_folder_name_label()}</Label
        >
        <Input
          id="bookmark-new-folder"
          placeholder={m.circles_bookmarks_folder_name_label()}
          maxlength={TEAM_BOOKMARK_NAME_MAX_LENGTH}
          bind:value={newFolderName}
          onkeydown={submitOnEnter}
          aria-invalid={formError?.field === "newFolderName"}
          aria-describedby={formError?.field === "newFolderName"
            ? "bookmark-new-folder-error"
            : undefined}
        />
        {@render fieldError("newFolderName", "bookmark-new-folder-error")}
      {/if}
    </div>
  {/if}

  {#if limitReached}
    <p class="text-[13px] text-muted-foreground">
      {m.circles_bookmarks_limit_hint({ limit: TEAM_BOOKMARK_LIMIT })}
    </p>
  {/if}
</div>

<ResponsiveDialog.Footer
  class="shrink-0 gap-2 p-5 pt-4"
  drawerClass="pb-[max(1.25rem,env(safe-area-inset-bottom))]"
>
  {#if !isPhone.current}
    <ResponsiveDialog.Cancel disabled={submitted}
      >{m.common_actions_cancel()}</ResponsiveDialog.Cancel
    >
  {/if}
  <ResponsiveDialog.Action
    class="min-h-11 bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80"
    onclick={submit}
    disabled={submitted || limitReached}
  >
    {copy.action}
  </ResponsiveDialog.Action>
</ResponsiveDialog.Footer>

{#snippet fieldError(field: BookmarkFormField, id: string)}
  {#if formError?.field === field}
    <p {id} role="alert" class="text-[13px] text-destructive">{formError.message}</p>
  {/if}
{/snippet}
