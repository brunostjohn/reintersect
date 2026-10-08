<script module lang="ts">
  export interface AgentChatSharingCircle {
    readonly id: string;
    readonly name: string;
    readonly emoji: string;
  }

  export type AgentChatSharingView =
    | { readonly status: "loading" }
    | { readonly status: "failed" }
    | {
        readonly status: "ready";
        readonly circles: readonly AgentChatSharingCircle[];
        readonly selectedId: string | null;
        readonly paused: boolean;
      };
</script>

<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import PreferenceRow from "$lib/components/ui/settings/parts/user/PreferenceRow.svelte";

  const OFF = "off";
  const PAUSED = "paused";

  interface Props {
    view: AgentChatSharingView;
    onChange: (teamId: string | null) => void;
    onRetry: () => void;
  }

  const { view, onChange, onRetry }: Props = $props();

  const headingId = $props.id();
  const circleOptions = $derived(
    view.status === "ready"
      ? [
          { value: OFF, label: m.settings_agents_sharing_off() },
          ...view.circles.map(({ id, emoji, name }) => ({ value: id, label: name, emoji })),
        ]
      : [],
  );
  const options = $derived(
    view.status === "ready" && view.paused
      ? [{ value: PAUSED, label: m.settings_agents_sharing_paused() }, ...circleOptions]
      : circleOptions,
  );
  const value = $derived.by(() => {
    if (view.status !== "ready") return OFF;
    if (view.paused) return PAUSED;

    return view.selectedId ?? OFF;
  });
</script>

<section class="mt-8 space-y-2.5" aria-labelledby={headingId}>
  <h2 id={headingId} class="text-sm font-medium text-muted-foreground">
    {m.settings_agents_sharing_heading()}
  </h2>

  <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
    {#if view.status === "loading"}
      <div class="flex items-center gap-4 px-4 py-4 sm:px-5" role="status" aria-busy="true">
        <div class="min-w-0 flex-1 space-y-1.5">
          <Skeleton class="h-4 w-36" />
          <Skeleton class="h-3 w-full max-w-80" />
        </div>
        <Skeleton class="h-9 w-28 shrink-0 rounded-md" />
      </div>
    {:else if view.status === "failed"}
      <div class="flex items-center gap-3 px-4 py-4 sm:px-5" role="alert">
        <CircleAlert class="size-4 shrink-0 text-destructive" aria-hidden="true" />
        <p class="min-w-0 flex-1 text-[13px] text-muted-foreground">
          {m.settings_agents_sharing_load_failed()}
        </p>
        <Button variant="outline" size="sm" class="shrink-0" onclick={onRetry}>
          <RotateCcw class="size-3.5" aria-hidden="true" />
          {m.common_actions_try_again()}
        </Button>
      </div>
    {:else if view.circles.length === 0 && !view.paused}
      <div class="px-4 py-4 sm:px-5">
        <p class="text-sm font-medium">{m.settings_agents_sharing_label()}</p>
        <p class="mt-px text-[13px] text-muted-foreground">
          {m.settings_agents_sharing_no_public_circles()}
        </p>
      </div>
    {:else}
      <PreferenceRow
        label={m.settings_agents_sharing_label()}
        description={view.paused
          ? m.settings_agents_sharing_paused_description()
          : m.settings_agents_sharing_description()}
        {value}
        {options}
        onChange={(next) => onChange(next === OFF ? null : next)}
      />
    {/if}
  </div>
</section>
