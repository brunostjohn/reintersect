<script module lang="ts">
  import type { HomeCardWorkingView } from "./importStage";
  import { m } from "@reintersect/copy/messages";
  import { filesEstimatedLine, filesProgressLine, rememberingProgressLine } from "./homeCopy";

  const historyLine = (done: number, total: number) =>
    total === 0
      ? m.chat_import_progress_starting()
      : m.chat_import_progress_reading_history({ done, count: total });

  const workingLine = (view: HomeCardWorkingView) => {
    if (view.kind === "parsing") return m.chat_import_progress_reading_parts({ count: view.parts });
    if (view.kind === "readingHistory") return historyLine(view.done, view.total);
    if (view.kind === "downloadingFiles") return filesProgressLine(view.downloaded, view.total);
    if (view.kind === "remembering") return rememberingProgressLine(view.done, view.planned);
    if (view.kind === "promoting") return m.chat_import_progress_promoting({ count: view.threads });
    if (view.messages === 0) return m.chat_import_progress_starting();

    return m.chat_import_progress_so_far({
      messages: m.chat_import_count_messages({ count: view.messages }),
      threads: m.chat_import_count_threads({ count: view.threads }),
    });
  };
</script>

<script lang="ts">
  import { Progress, Shimmer } from "@reintersect/ui";
  import { etaLine } from "./importStage";

  interface Props {
    view: HomeCardWorkingView;
  }

  const { view }: Props = $props();

  const reading = $derived(view.kind === "readingHistory" ? view : null);
  const files = $derived(view.kind === "downloadingFiles" ? view : null);
  const remembering = $derived(view.kind === "remembering" ? view : null);
  const eta = $derived(files ? etaLine(files.estimatedEndAt, Date.now()) : null);
  const line = $derived(
    files && eta ? filesEstimatedLine(files.downloaded, files.total) : workingLine(view),
  );
  const archivedMessages = $derived.by(() => {
    if (view.kind === "promoting")
      return m.chat_import_progress_in_archive({ count: view.messages });
    if (view.kind === "readingHistory" && view.messages > 0) {
      return m.chat_import_progress_in_archive({ count: view.messages });
    }

    return null;
  });
</script>

<div class="flex flex-col gap-2.5" role="status" aria-live="polite">
  <Shimmer as="p" class="text-pretty text-[13px] leading-5 text-muted-foreground tabular-nums">
    {line}
  </Shimmer>

  {#if reading && reading.total > 0}
    <Progress
      value={reading.done}
      max={reading.total}
      class="h-1 bg-muted"
      aria-label={m.chat_import_progress_history_label()}
    />
  {/if}

  {#if files && files.total > 0}
    <Progress
      value={files.downloaded}
      max={files.total}
      class="h-1 bg-muted"
      aria-label={m.chat_import_progress_files_label()}
    />
  {/if}

  {#if remembering && remembering.planned > 0}
    <Progress
      value={remembering.done}
      max={remembering.planned}
      class="h-1 bg-muted"
      aria-label={m.chat_import_progress_memory_label()}
    />
  {/if}

  {#if eta}
    <p class="text-[12px] text-muted-foreground">{eta}</p>
  {/if}

  {#if archivedMessages}
    <p class="text-[12px] text-muted-foreground tabular-nums">{archivedMessages}</p>
  {/if}
</div>
