<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { FileChangeStatus, StreamedCommitOutput } from "./codingActivity";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import GitCommitIcon from "@lucide/svelte/icons/git-commit-horizontal";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, cn } from "@reintersect/ui";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import MessageCopyButton from "$lib/components/agents/messages/MessageCopyButton.svelte";
  import CodingAuthorAvatar from "./CodingAuthorAvatar.svelte";
  import { createCollapsiblePresence } from "./collapsiblePresence.svelte";

  interface MoreFiles {
    load: () => void;
    loading: boolean;
    attach: Attachment<HTMLElement>;
  }

  interface Props {
    commit: StreamedCommitOutput;
    disclosureKey?: string;
    moreFiles?: MoreFiles;
  }

  const { commit, disclosureKey, moreFiles }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey);

  const MINUTE_MS = 60_000;
  const HOUR_MS = 3_600_000;
  const DAY_MS = 86_400_000;
  const SHORT_SHA_LENGTH = 7;

  const RELATIVE_TIME = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const ABSOLUTE_TIME = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

  const STATUS_LETTERS: Record<FileChangeStatus, string> = {
    created: "A",
    deleted: "D",
    modified: "M",
    renamed: "R",
  };
  const STATUS_TONES: Record<FileChangeStatus, string> = {
    created: "text-emerald-800 dark:text-emerald-400",
    deleted: "text-red-700 dark:text-red-400",
    modified: "text-amber-800 dark:text-amber-400",
    renamed: "text-blue-600 dark:text-blue-400",
  };

  const formatRelative = (value: Date) => {
    const elapsed = value.getTime() - Date.now();
    const magnitude = Math.abs(elapsed);

    if (magnitude < MINUTE_MS) return RELATIVE_TIME.format(Math.round(elapsed / 1000), "second");
    if (magnitude < HOUR_MS) return RELATIVE_TIME.format(Math.round(elapsed / MINUTE_MS), "minute");
    if (magnitude < DAY_MS) return RELATIVE_TIME.format(Math.round(elapsed / HOUR_MS), "hour");

    return RELATIVE_TIME.format(Math.round(elapsed / DAY_MS), "day");
  };

  const splitPath = (path: string) => {
    const boundary = path.lastIndexOf("/");

    if (boundary === -1) return { directory: "", name: path };

    return { directory: path.slice(0, boundary + 1), name: path.slice(boundary + 1) };
  };

  const files = $derived(
    (commit.files ?? []).flatMap((file) =>
      file?.path === undefined ? [] : [{ ...file, path: file.path }],
    ),
  );
  const expandable = $derived(files.length > 0);
  const shortSha = $derived(commit.sha.slice(0, SHORT_SHA_LENGTH));
  const author = $derived(
    commit.author?.name?.trim() ? { ...commit.author, name: commit.author.name } : undefined,
  );
  const committedAt = $derived.by(() => {
    if (!commit.committedAt) return;

    const parsed = new Date(commit.committedAt);

    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  });

  const open = $derived(disclosure.intent ?? false);

  const filesPresence = createCollapsiblePresence(() => open);
</script>

{#snippet identity()}
  {#if author}
    <CodingAuthorAvatar name={author.name} imageUrl={author.avatarUrl} />
  {/if}

  <span
    data-commit-message
    class="text-foreground min-w-0 flex-1 truncate text-[13px] font-medium"
    title={commit.message}
  >
    {commit.message}
  </span>
{/snippet}

<Collapsible.Root
  {open}
  onOpenChange={disclosure.set}
  data-commit-card
  class="group/commit bg-muted/30 rounded-md border text-xs"
>
  <div class="flex items-center gap-2 px-3 pt-2">
    {#if expandable}
      <Collapsible.Trigger
        class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left [&:hover_[data-commit-message]]:underline"
      >
        {@render identity()}
      </Collapsible.Trigger>
    {:else}
      <div class="flex min-w-0 flex-1 items-center gap-2">
        {@render identity()}
      </div>
    {/if}

    <MessageCopyButton
      text={() => commit.sha}
      label={m.agents_activity_commit_copy_hash()}
      class="-my-1 h-6 w-6 shrink-0"
    />

    {#if expandable}
      <ChevronDownIcon
        class="text-muted-foreground pointer-events-none size-3.5 shrink-0 transition-transform group-data-[state=open]/commit:rotate-180"
      />
    {/if}
  </div>

  <p class="text-muted-foreground mt-1 flex items-center gap-1.5 px-3 text-[11px] [&_svg]:shrink-0">
    <GitCommitIcon class="size-3" />
    <span class="font-mono">{shortSha}</span>

    {#if committedAt}
      <span aria-hidden="true">·</span>
      <time datetime={committedAt.toISOString()} title={ABSOLUTE_TIME.format(committedAt)}>
        {formatRelative(committedAt)}
      </time>
    {/if}

    {#if commit.repository}
      <span aria-hidden="true">·</span>
      <span class="min-w-0 truncate font-mono" title={commit.repository}>{commit.repository}</span>
    {/if}
  </p>

  <p class="text-muted-foreground flex items-center gap-2 px-3 pt-1 pb-2 text-[11px]">
    {#if commit.additions !== undefined}
      <span class="font-mono text-emerald-800 tabular-nums dark:text-emerald-400">
        +{commit.additions}
      </span>
    {/if}
    {#if commit.deletions !== undefined}
      <span class="font-mono text-red-700 tabular-nums dark:text-red-400">−{commit.deletions}</span>
    {/if}
    {#if commit.filesChanged !== undefined}
      <span>{m.agents_activity_commit_files_changed({ count: commit.filesChanged })}</span>
    {/if}
  </p>

  <Collapsible.Content
    class="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden"
  >
    {#if filesPresence.present}
      <div class="space-y-0.5 border-t px-1 py-1.5">
        {#each files as file (file.path)}
          {@const parts = splitPath(file.path)}
          <div class="hover:bg-muted/50 flex items-center gap-2 rounded px-2 py-1">
            <span
              class={cn("shrink-0 font-mono text-[11px] font-medium", file.status ? STATUS_TONES[file.status] : undefined)}
            >
              {file.status ? STATUS_LETTERS[file.status] : ""}
            </span>

            <span class="min-w-0 flex-1 break-all font-mono text-[11px]" title={file.path}>
              {#if file.status === "renamed" && file.previousPath}
                <span class="text-muted-foreground">{file.previousPath} → </span>
              {/if}
              <span class="text-muted-foreground">{parts.directory}</span
              ><span class="text-foreground">{parts.name}</span>
            </span>

            {#if file.binary}
              <span
                class="text-muted-foreground shrink-0 rounded-full border px-1.5 text-[11px] leading-4"
              >
                {m.agents_activity_file_binary()}
              </span>
            {:else}
              {#if (file.additions ?? 0) > 0}
                <span
                  class="shrink-0 font-mono text-[11px] text-emerald-800 tabular-nums dark:text-emerald-400"
                >
                  +{file.additions}
                </span>
              {/if}
              {#if (file.deletions ?? 0) > 0}
                <span
                  class="shrink-0 font-mono text-[11px] text-red-700 tabular-nums dark:text-red-400"
                >
                  −{file.deletions}
                </span>
              {/if}
            {/if}
          </div>
        {/each}

        {#if commit.filesTruncated && commit.filesChanged !== undefined}
          <p
            class="text-muted-foreground flex flex-wrap items-baseline gap-x-2 px-2 pt-1 text-[11px]"
          >
            <span data-commit-files-truncated>
              {m.agents_activity_commit_files_truncated({
                shown: files.length,
                total: commit.filesChanged,
              })}
            </span>
            {#if moreFiles}
              <button
                type="button"
                class="text-foreground hover:text-foreground/80 cursor-pointer underline underline-offset-2"
                aria-busy={moreFiles.loading || undefined}
                onclick={moreFiles.load}
                {@attach moreFiles.attach}
              >
                {m.agents_activity_commit_files_show_all()}
              </button>
            {/if}
          </p>
        {/if}
      </div>
    {/if}
  </Collapsible.Content>
</Collapsible.Root>
