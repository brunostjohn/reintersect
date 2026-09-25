<script lang="ts">
  import type { PageProps } from "./$types";
  import Check from "@lucide/svelte/icons/check";
  import Download from "@lucide/svelte/icons/download";
  import FileText from "@lucide/svelte/icons/file-text";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { Cause, Effect, Exit, Option } from "effect";
  import { onMount } from "svelte";
  import { APIClient, ReintersectClientRuntime } from "$lib/effect";
  import { useTitle } from "$lib/hooks";
  import { testIdProps } from "$lib/utils";

  type DownloadState = "checking" | "started" | "expired" | "failed";

  const MINIMUM_CHECKING_DURATION_MS = 2000;

  const { data }: PageProps = $props();

  let downloadState = $state<DownloadState>("checking");
  let fileName = $state<string>();

  useTitle((titleStore) => {
    titleStore.title = m.settings_workspace_shared_file_page_title({
      fileName: fileName ?? m.settings_workspace_shared_file_label(),
    });
  });

  const resolveDownloadLink = Effect.gen(function* () {
    const client = yield* APIClient;
    return yield* client.Files.resolveDownloadLink({
      path: { shareId: data.shareId },
    });
  });

  const isExpiredCause = (cause: Cause.Cause<{ readonly _tag: string }>) =>
    Option.exists(Cause.failureOption(cause), (error) => error._tag === "NotFoundError");

  const resolveDownload = () => ReintersectClientRuntime.runPromiseExit(resolveDownloadLink);

  const saveFile = (url: string, downloadName: string) => {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = downloadName;
    anchor.click();
  };

  const startDownload = async () => {
    downloadState = "checking";
    const minimumCheckingTime = new Promise<void>((resolve) => {
      setTimeout(resolve, MINIMUM_CHECKING_DURATION_MS);
    });

    try {
      const [exit] = await Promise.all([resolveDownload(), minimumCheckingTime]);

      if (Exit.isFailure(exit)) {
        downloadState = isExpiredCause(exit.cause) ? "expired" : "failed";
        return;
      }

      const { fileName: resolvedFileName, url } = exit.value;
      fileName = resolvedFileName;
      saveFile(url, resolvedFileName);
      downloadState = "started";
    } catch {
      await minimumCheckingTime;
      downloadState = "failed";
    }
  };

  onMount(startDownload);
</script>

<main
  class="relative flex min-h-full w-full items-center justify-center overflow-hidden px-4 py-12 sm:px-8"
>
  <div
    class="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-border to-transparent"
  ></div>

  <section class="w-full max-w-xl" aria-live="polite" aria-busy={downloadState === "checking"}>
    <div class="mb-6 flex items-center gap-3 px-1">
      <div class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted">
        <FileText class="size-5 text-muted-foreground" />
      </div>
      <div class="min-w-0">
        <p class="text-xs font-medium tracking-wide text-muted-foreground">
          {m.settings_workspace_shared_file_label()}
        </p>
        <h1 class="truncate text-base font-semibold tracking-tight" title={fileName}>
          {fileName ?? m.settings_workspace_shared_file_label()}
        </h1>
      </div>
    </div>

    <div class="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
      {#if downloadState === "checking"}
        <div
          class="flex min-h-64 flex-col justify-between p-7 sm:p-9"
          {...testIdProps("downloadCheckingCard")}
        >
          <div class="flex items-start gap-4">
            <div class="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
              <LoaderCircle class="size-5 animate-spin text-foreground" />
            </div>
            <div class="space-y-1.5">
              <h2 class="text-xl font-semibold tracking-tight">
                {m.settings_workspace_shared_file_checking_title()}
              </h2>
              <p class="max-w-md text-sm leading-6 text-muted-foreground">
                {m.settings_workspace_shared_file_checking_description()}
              </p>
            </div>
          </div>

          <div class="space-y-3">
            <div class="h-1.5 overflow-hidden rounded-full bg-muted">
              <div class="download-progress h-full w-2/5 rounded-full bg-foreground"></div>
            </div>
            <p class="text-xs text-muted-foreground">
              {m.settings_workspace_shared_file_checking_hint()}
            </p>
          </div>
        </div>
      {:else if downloadState === "started"}
        <div
          class="flex min-h-64 flex-col justify-between p-7 sm:p-9"
          {...testIdProps("downloadStartedCard")}
        >
          <div class="flex items-start gap-4">
            <div
              class="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background"
            >
              <Check class="size-5" />
            </div>
            <div class="space-y-1.5">
              <h2 class="text-xl font-semibold tracking-tight">
                {m.settings_workspace_shared_file_started_title()}
              </h2>
              <p class="max-w-md text-sm leading-6 text-muted-foreground">
                {m.settings_workspace_shared_file_started_description()}
              </p>
            </div>
          </div>

          <div class="flex flex-col gap-2 sm:flex-row">
            <Button class="sm:w-fit" onclick={startDownload}>
              <Download class="size-4" />
              {m.settings_workspace_shared_file_download_again()}
            </Button>
          </div>
        </div>
      {:else}
        <div
          class={`flex min-h-64 flex-col p-7 sm:p-9 ${downloadState === "failed" ? "justify-between" : "justify-center"}`}
          {...testIdProps("downloadErrorCard")}
        >
          <div class="flex items-start gap-4">
            <div
              class="flex size-10 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive"
            >
              <TriangleAlert class="size-5" />
            </div>
            <div class="space-y-1.5">
              <h2 class="text-xl font-semibold tracking-tight">
                {downloadState === "expired"
                  ? m.settings_workspace_shared_file_expired_title()
                  : m.settings_workspace_shared_file_failed_title()}
              </h2>
              <p class="max-w-md text-sm leading-6 text-muted-foreground">
                {downloadState === "expired"
                  ? m.settings_workspace_shared_file_expired_description()
                  : m.settings_workspace_shared_file_failed_description()}
              </p>
            </div>
          </div>

          {#if downloadState === "failed"}
            <div class="flex flex-col gap-2 sm:flex-row">
              <Button class="sm:w-fit" onclick={startDownload}>
                {m.common_actions_try_again()}
              </Button>
            </div>
          {/if}
        </div>
      {/if}
    </div>

    <p class="mt-4 px-1 text-xs leading-5 text-muted-foreground">
      {m.settings_workspace_shared_file_privacy_note()}
    </p>
  </section>
</main>

<style>
  .download-progress {
    animation: download-progress 1.35s ease-in-out infinite;
  }

  @keyframes download-progress {
    0% {
      transform: translateX(-110%);
    }
    100% {
      transform: translateX(360%);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .download-progress {
      width: 100%;
      animation: none;
      opacity: 0.55;
    }
  }
</style>
