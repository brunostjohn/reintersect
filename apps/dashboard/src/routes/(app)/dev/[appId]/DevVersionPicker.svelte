<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PlaygroundCurrentVersion, PlaygroundVersionOption } from "./playgroundVersions";
  import { m } from "@reintersect/copy/messages";
  import { Button, Select } from "@reintersect/ui";
  import DevAlert from "./DevAlert.svelte";

  interface Props {
    children?: Snippet;
    current: PlaygroundCurrentVersion;
    versions: readonly PlaygroundVersionOption[];
    linkedVersionId?: string;
    switching: boolean;
    failed: boolean;
    onSwitch: (versionId: string) => void;
  }

  const { children, current, versions, linkedVersionId, switching, failed, onSwitch }: Props =
    $props();

  const selected = $derived(versions.find((version) => version.id === current.id));
  const linkedAway = $derived(linkedVersionId !== undefined && linkedVersionId !== current.id);
  const linked = $derived(
    linkedAway ? versions.find((version) => version.id === linkedVersionId) : undefined,
  );

  const choose = (versionId: string) => {
    if (versionId === current.id) return;

    onSwitch(versionId);
  };
</script>

<div class="flex min-w-0 flex-col gap-4">
  <div class="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-3">
    {@render children?.()}
    {#if versions.length > 1}
      <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <p class="text-[13px] text-muted-foreground">{m.apps_playground_version_running()}</p>
        <Select.Root type="single" value={current.id} onValueChange={choose} disabled={switching}>
          <Select.Trigger
            aria-label={m.apps_playground_version_label()}
            class="h-8 w-auto max-w-full gap-2 rounded-full bg-secondary px-3 py-0 text-[13px] font-medium text-secondary-foreground shadow-none transition-colors hover:bg-secondary/80 focus:ring-0 focus:ring-offset-0 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span class="truncate tabular-nums">
              {selected?.label ?? m.apps_versions_number({ number: current.number })}
            </span>
          </Select.Trigger>
          <Select.Content class="min-w-60">
            {#each versions as version (version.id)}
              <Select.Item value={version.id} label={version.label}>
                <div class="flex min-w-0 flex-col">
                  <span class="tabular-nums">{version.label}</span>
                  <span class="truncate text-xs text-muted-foreground">{version.source}</span>
                </div>
              </Select.Item>
            {/each}
          </Select.Content>
        </Select.Root>
      </div>
    {:else}
      <p class="text-[13px] text-muted-foreground">
        {m.apps_playground_version({ number: current.number })}
      </p>
    {/if}
  </div>
  {#if linked}
    <div
      class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-muted/40 px-3 py-2"
      role="status"
    >
      <p class="min-w-0 flex-1 text-pretty text-[13px]">
        {m.apps_playground_version_linked({ number: linked.number, current: current.number })}
      </p>
      <Button
        variant="outline"
        class="h-8 shrink-0 rounded-full px-3 text-[13px]"
        disabled={switching}
        onclick={() => choose(linked.id)}
      >
        {m.apps_playground_version_switch({ number: linked.number })}
      </Button>
    </div>
  {:else if linkedAway}
    <p
      class="text-pretty rounded-lg border border-border bg-muted/40 px-3 py-2 text-[13px]"
      role="status"
    >
      {m.apps_playground_version_mismatch()}
    </p>
  {/if}
  {#if failed}
    <DevAlert title={m.apps_playground_version_switch_failed()} />
  {/if}
</div>
