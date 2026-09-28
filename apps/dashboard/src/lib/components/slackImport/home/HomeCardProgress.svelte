<script module lang="ts">
  import type { HomeCardWorkingView } from "./importStage";
  import { m } from "@reintersect/copy/messages";
  import { filesProgressLine, rememberingProgressLine } from "$lib/components/slackImport/copy";

  const workingLine = (view: HomeCardWorkingView) => {
    if (view.kind === "parsing")
      return m.slack_import_progress_reading_parts({ count: view.parts });
    if (view.kind === "downloadingFiles") return filesProgressLine(view.downloaded, view.total);
    if (view.kind === "remembering") return rememberingProgressLine(view.done, view.planned);
    if (view.kind === "promoting")
      return m.slack_import_progress_promoting({ count: view.threads });
    if (view.messages === 0) return m.slack_import_progress_starting();

    return m.slack_import_progress_so_far({
      messages: m.slack_import_count_messages({ count: view.messages }),
      threads: m.slack_import_count_threads({ count: view.threads }),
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

  const line = $derived(workingLine(view));
  const files = $derived(view.kind === "downloadingFiles" ? view : null);
  const remembering = $derived(view.kind === "remembering" ? view : null);
  const eta = $derived(files ? etaLine(files.estimatedEndAt, Date.now()) : null);
  const promotedMessages = $derived(
    view.kind === "promoting" ? m.slack_import_progress_in_archive({ count: view.messages }) : null,
  );
</script>

<div class="flex flex-col gap-2.5" role="status" aria-live="polite">
  <Shimmer as="p" class="text-pretty text-[13px] leading-5 text-muted-foreground tabular-nums">
    {line}
  </Shimmer>

  {#if files && files.total > 0}
    <Progress
      value={files.downloaded}
      max={files.total}
      class="h-1 bg-muted"
      aria-label={m.slack_import_progress_files_label()}
    />
  {/if}

  {#if remembering && remembering.planned > 0}
    <Progress
      value={remembering.done}
      max={remembering.planned}
      class="h-1 bg-muted"
      aria-label={m.slack_import_progress_memory_label()}
    />
  {/if}

  {#if eta}
    <p class="text-[12px] text-muted-foreground">{eta}</p>
  {/if}

  {#if promotedMessages}
    <p class="text-[12px] text-muted-foreground tabular-nums">{promotedMessages}</p>
  {/if}
</div>
