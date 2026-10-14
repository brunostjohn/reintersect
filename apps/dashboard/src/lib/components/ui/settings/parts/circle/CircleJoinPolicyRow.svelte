<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { isEveryoneCircle } from "@reintersect/effect/schema";
  import { Switch } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { useCirclePermissions } from "$lib/hooks";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const ROW_CLASS = "flex items-center gap-4 border-t border-border/70 px-4 py-4 sm:px-5";

  const circleQuery = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: slug }));
  const circlePermissions = useCirclePermissions(() => ({ slug }));
  const setJoinPolicy = useZeroMutation(() => ({
    mutator: mutators.team.setJoinPolicy,
    errorMessage: m.settings_circle_access_join_failed(),
  }));

  const circle = $derived(circleQuery.current);
  const canEdit = $derived(circlePermissions.hasRole(["owner", "admin"]));
</script>

{#if circle && isEveryoneCircle(circle)}
  <div class={ROW_CLASS}>
    <div class="min-w-0 flex-1">
      <p class="text-sm font-medium">{m.settings_circle_access_everyone_label()}</p>
      <p class="mt-px text-[13px] text-muted-foreground">
        {m.settings_circle_access_everyone_description()}
      </p>
    </div>
  </div>
{:else if circle && canEdit && circle.visibility === "public"}
  {@const teamId = circle.id}
  <div class={ROW_CLASS}>
    <label for="circle-join-policy" class="min-w-0 flex-1 cursor-pointer select-none">
      <span id="circle-join-policy-label" class="block text-sm font-medium">
        {m.settings_circle_access_join_label()}
      </span>
      <span
        id="circle-join-policy-description"
        class="mt-px block text-[13px] text-muted-foreground"
      >
        {m.settings_circle_access_join_description()}
      </span>
    </label>
    <Switch
      id="circle-join-policy"
      aria-labelledby="circle-join-policy-label"
      aria-describedby="circle-join-policy-description"
      class="shrink-0"
      checked={circle.joinPolicy === "default"}
      onCheckedChange={(checked) =>
        void setJoinPolicy.mutate({ teamId, joinPolicy: checked ? "default" : "open" })}
    />
  </div>
{/if}
