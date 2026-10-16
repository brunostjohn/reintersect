<script lang="ts">
  import type { AppDetail, AppRuntimeWarning, ArchiveAppResult } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, Button } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { AppsRPCClient, eq } from "$lib/effect";
  import { appsFailureLine } from "./appFailures";
  import RuntimeWarningNotice from "./RuntimeWarningNotice.svelte";

  interface Props {
    app: AppDetail;
  }

  const { app }: Props = $props();

  let confirmOpen = $state(false);
  let warning = $state<AppRuntimeWarning | null>(null);

  const archive = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* AppsRPCClient;

        return yield* client.ArchiveApp({ appId: app.id });
      }),
      onSuccess: (result: ArchiveAppResult) => {
        confirmOpen = false;
        warning = result.runtimeWarning ?? null;
      },
    }),
  );

  const failure = $derived(
    archive.isError ? appsFailureLine(archive.error, m.apps_archive_failed()) : null,
  );
</script>

{#if warning}
  <div class="mt-6">
    <RuntimeWarningNotice {warning} />
  </div>
{/if}

{#if app.archivedAt === null}
  <section class="mt-12" aria-labelledby="app-danger-zone-heading">
    <h2 id="app-danger-zone-heading" class="mb-2.5 text-[13px] font-semibold">
      {m.apps_danger_zone_heading()}
    </h2>
    <div
      class="flex items-center justify-between gap-4 rounded-xl border border-muted-foreground/20 px-4 py-4 sm:px-5"
    >
      <div class="min-w-0">
        <p class="text-sm font-medium">{m.apps_archive_title()}</p>
        <p class="mt-px text-[13px] text-muted-foreground">{m.apps_archive_description()}</p>
      </div>
      <Button
        variant="secondary"
        class="h-8 shrink-0 rounded-md px-3 text-[13px]"
        onclick={() => {
          archive.reset();
          confirmOpen = true;
        }}
      >
        {m.apps_archive_action()}
      </Button>
    </div>
  </section>
{/if}

<AlertDialog.Root
  open={confirmOpen}
  onOpenChange={(open) => {
    if (!archive.isPending) confirmOpen = open;
  }}
>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.apps_archive_confirm_title({ name: app.name })}</AlertDialog.Title>
      <AlertDialog.Description>{m.apps_archive_confirm_description()}</AlertDialog.Description>
    </AlertDialog.Header>
    {#if failure}
      <p class="text-sm text-destructive" role="alert">{failure}</p>
    {/if}
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={archive.isPending}>
        {m.common_actions_cancel()}
      </AlertDialog.Cancel>
      <Button
        variant="destructive"
        disabled={archive.isPending}
        onclick={() => archive.mutate(undefined)}
      >
        {#if archive.isPending}
          <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
          {m.apps_archive_pending()}
        {:else}
          {m.apps_archive_confirm()}
        {/if}
      </Button>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
