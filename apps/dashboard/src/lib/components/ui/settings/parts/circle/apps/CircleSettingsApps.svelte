<script lang="ts">
  import type { AppStreamRowActions } from "./types";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import CircleSettingsPage from "$lib/components/ui/settings/parts/circle/CircleSettingsPage.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import AppStreamSettingsRow from "./AppStreamSettingsRow.svelte";

  interface Props extends AppStreamRowActions {
    slug: string;
    oncreate?: () => void;
  }

  const { slug, oncreate, onedit, onregenerate, onrevoke }: Props = $props();

  const SKELETON_ROWS = ["first", "second", "third"];

  const circleQuery = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: slug }));
  const teamId = $derived(
    !circleQuery.stale && circleQuery.current?.slug === slug ? circleQuery.current.id : undefined,
  );
  const streamsQuery = useZeroQuery(() =>
    teamId === undefined ? undefined : queries.appStreams.forCircle({ teamId }),
  );
  const loading = $derived(
    streamsQuery.stale || (!streamsQuery.notFound && (streamsQuery.current?.length ?? 0) === 0),
  );
  const webhookStreams = $derived(
    (streamsQuery.current ?? []).filter((stream) => stream.appInstallId === null),
  );
</script>

<CircleSettingsPage
  {slug}
  title={m.settings_circle_webhooks_title()}
  description={m.settings_circle_apps_description()}
>
  {#if !streamsQuery.stale && streamsQuery.error}
    <div
      class="flex min-h-40 items-center justify-center rounded-xl border border-muted-foreground/20 px-4 text-center"
    >
      <p class="text-sm text-muted-foreground" role="alert">
        {m.settings_circle_webhooks_load_failed()}
      </p>
    </div>
  {:else if loading}
    <div
      class="overflow-hidden rounded-xl border border-muted-foreground/20"
      role="status"
      aria-label={m.settings_circle_apps_loading()}
      aria-busy="true"
    >
      {#each SKELETON_ROWS as row, index (row)}
        <div
          class={[
            "flex h-14 items-center gap-3 px-4 sm:px-5",
            index > 0 && "border-t border-border/70",
          ]}
        >
          <Skeleton class="size-8 shrink-0 rounded-full" />
          <div class="min-w-0 flex-1 space-y-1.5">
            <Skeleton class="h-3.5 w-32" />
            <Skeleton class="h-3 w-48 max-w-[50vw]" />
          </div>
          <Skeleton class="h-5 w-16 shrink-0 rounded-full" />
        </div>
      {/each}
    </div>
  {:else}
    <ul
      aria-label={m.settings_circle_webhooks_title()}
      class="divide-y divide-border/70 overflow-hidden rounded-xl border border-muted-foreground/20"
    >
      <li>
        <button
          type="button"
          class="group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
          onclick={() => oncreate?.()}
        >
          <span
            class="flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/40 text-muted-foreground"
          >
            <Plus class="size-4" />
          </span>
          <span
            class="text-sm font-medium text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
          >
            {m.settings_circle_apps_add()}
          </span>
        </button>
      </li>
      {#each webhookStreams as stream (stream.id)}
        <AppStreamSettingsRow {slug} {stream} {onedit} {onregenerate} {onrevoke} />
      {/each}
    </ul>
  {/if}
</CircleSettingsPage>
