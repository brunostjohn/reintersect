<script lang="ts">
  import type { CommitFile, CommitOutput, FileChangeStatus } from "./codingActivity";
  import CheckIcon from "@lucide/svelte/icons/check";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import CopyIcon from "@lucide/svelte/icons/copy";
  import GitCommitIcon from "@lucide/svelte/icons/git-commit-horizontal";
  import { Collapsible, cn } from "@reintersect/ui";
  import { createCollapsiblePresence } from "./collapsiblePresence.svelte";
  import { getHeightPinContext } from "./heightPin";

  interface Props {
    commit: CommitOutput;
  }

  const { commit }: Props = $props();

  const MINUTE_MS = 60_000;
  const HOUR_MS = 3_600_000;
  const DAY_MS = 86_400_000;
  const COPIED_RESET_MS = 1500;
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
    created: "text-emerald-600 dark:text-emerald-400",
    deleted: "text-red-600 dark:text-red-400",
    modified: "text-amber-600 dark:text-amber-400",
    renamed: "text-blue-600 dark:text-blue-400",
  };

  const heightPin = getHeightPinContext();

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

  const files = $derived<CommitFile[]>(commit.files ?? []);
  const expandable = $derived(files.length > 0);
  const shortSha = $derived(commit.sha.slice(0, SHORT_SHA_LENGTH));
  const initials = $derived.by(() => {
    const name = commit.author?.name?.trim();

    if (!name) return;

    const letters = name
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join("");

    return letters === "" ? undefined : letters;
  });
  const committedAt = $derived.by(() => {
    if (!commit.committedAt) return;

    const parsed = new Date(commit.committedAt);

    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  });

  let open = $state(false);
  let copied = $state(false);

  const filesPresence = createCollapsiblePresence(() => open);

  const handleOpenChange = (next: boolean) => {
    open = next;
    heightPin?.release();
  };

  $effect(() => {
    if (!copied) return;

    const timer = setTimeout(() => (copied = false), COPIED_RESET_MS);

    return () => clearTimeout(timer);
  });

  const copySha = async () => {
    try {
      await navigator.clipboard.writeText(commit.sha);
      copied = true;
    } catch {
      copied = false;
    }
  };
</script>

{#snippet identity()}
  {#if initials}
    <span
      class="bg-muted text-muted-foreground flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-medium"
    >
      {initials}
    </span>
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
  onOpenChange={handleOpenChange}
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

    <button
      type="button"
      aria-label="Copy commit hash"
      class="text-muted-foreground hover:text-foreground focus-visible:ring-ring shrink-0 cursor-pointer rounded transition-colors focus-visible:ring-2 focus-visible:outline-none"
      onclick={copySha}
    >
      {#if copied}
        <CheckIcon class="size-3.5" />
      {:else}
        <CopyIcon class="size-3.5" />
      {/if}
    </button>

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
    <span class="font-mono text-emerald-600 tabular-nums dark:text-emerald-400">
      +{commit.additions}
    </span>
    <span class="font-mono text-red-600 tabular-nums dark:text-red-400">−{commit.deletions}</span>
    <span>{commit.filesChanged} {commit.filesChanged === 1 ? "file" : "files"} changed</span>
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
              class={cn("shrink-0 font-mono text-[11px] font-medium", STATUS_TONES[file.status])}
            >
              {STATUS_LETTERS[file.status]}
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
                class="text-muted-foreground shrink-0 rounded-full border px-1.5 text-[10px] leading-4"
              >
                Binary
              </span>
            {:else}
              {#if file.additions > 0}
                <span
                  class="shrink-0 font-mono text-[11px] text-emerald-600 tabular-nums dark:text-emerald-400"
                >
                  +{file.additions}
                </span>
              {/if}
              {#if file.deletions > 0}
                <span
                  class="shrink-0 font-mono text-[11px] text-red-600 tabular-nums dark:text-red-400"
                >
                  −{file.deletions}
                </span>
              {/if}
            {/if}
          </div>
        {/each}

        {#if commit.filesTruncated}
          <p class="text-muted-foreground px-2 pt-1 text-[11px]">
            Showing the first {files.length} of {commit.filesChanged} files.
          </p>
        {/if}
      </div>
    {/if}
  </Collapsible.Content>
</Collapsible.Root>
