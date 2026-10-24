<script lang="ts">
  import type { ProactiveReadState } from "./proactiveReads";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton, Switch } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    read: ProactiveReadState;
  }

  const { read }: Props = $props();

  const setGrant = useZeroMutation(() => ({
    mutator: mutators.proactiveRead.set,
    errorMessage: m.settings_agents_proactive_read_failed(),
  }));
  const id = $props.id();

  const toggle = (enabled: boolean) =>
    void setGrant.mutate({ source: read.target.source, key: read.target.key, enabled });
</script>

<div class="flex items-center gap-3" data-testid="proactive-read-switch">
  <label for="{id}-switch" class="min-w-0 flex-1 cursor-pointer select-none">
    <span class="block text-[13px] font-medium">{m.settings_agents_proactive_read_label()}</span>
    <span
      id="{id}-hint"
      class={["mt-px block text-xs", read.failed ? "text-destructive" : "text-muted-foreground"]}
    >
      {read.failed
        ? m.settings_agents_proactive_read_load_failed()
        : m.settings_agents_proactive_read_hint()}
    </span>
  </label>
  {#if read.enabled === undefined && !read.failed}
    <Skeleton class="h-6 w-11 shrink-0 rounded-full" />
  {:else}
    <Switch
      id="{id}-switch"
      class="shrink-0"
      aria-describedby="{id}-hint"
      disabled={read.failed}
      bind:checked={() => read.enabled ?? false, toggle}
    />
  {/if}
</div>
