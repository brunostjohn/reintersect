<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Skeleton, Switch } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
  const setDndCallsRing = useZeroMutation(() => ({
    mutator: mutators.member.setDndCallsRing,
    errorMessage: m.member_status_dnd_calls_failed(),
  }));

  const enabled = $derived(meMemberQuery.current?.dndCallsRing);
</script>

<section aria-labelledby="dnd-calls-heading" data-dnd-calls-setting="">
  <h2 id="dnd-calls-heading" class="mb-3 text-[15px] font-medium">
    {m.member_status_presence_dnd()}
  </h2>
  <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
    <div class="flex items-center gap-4 px-4 py-4 @sm:px-5">
      <label for="dnd-calls-ring" class="min-w-0 flex-1 select-none">
        <span class="block text-sm font-medium">{m.member_status_dnd_calls_label()}</span>
        <span class="mt-px block text-pretty text-[13px] text-muted-foreground">
          {m.member_status_dnd_calls_description()}
        </span>
      </label>
      {#if enabled !== undefined}
        <Switch
          id="dnd-calls-ring"
          class="shrink-0"
          checked={enabled}
          onCheckedChange={(next) => void setDndCallsRing.mutate({ enabled: next })}
        />
      {:else if meMemberQuery.error}
        <p role="alert" class="shrink-0 text-[13px] text-destructive">
          {m.common_feedback_settings_load_failed()}
        </p>
      {:else}
        <Skeleton class="h-6 w-11 shrink-0 rounded-full" />
      {/if}
    </div>
  </div>
</section>
