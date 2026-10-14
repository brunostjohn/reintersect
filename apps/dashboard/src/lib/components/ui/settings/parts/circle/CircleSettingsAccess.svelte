<script lang="ts">
  import Globe from "@lucide/svelte/icons/globe";
  import { m } from "@reintersect/copy/messages";
  import { isEveryoneCircle } from "@reintersect/effect/schema";
  import { queries } from "@reintersect/zero";
  import VisibilitySelect from "$lib/components/teams/VisibilitySelect.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import CircleJoinPolicyRow from "./CircleJoinPolicyRow.svelte";
  import CircleSettingsPage from "./CircleSettingsPage.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const circleQuery = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: slug }));
  const everyones = $derived(
    circleQuery.current !== undefined && isEveryoneCircle(circleQuery.current),
  );
</script>

<CircleSettingsPage
  {slug}
  title={m.common_labels_access()}
  description={m.settings_circle_access_description()}
>
  <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
    <div class="flex items-center gap-4 px-4 py-4 sm:px-5">
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium">{m.circles_visibility_label()}</p>
        <p class="mt-px text-[13px] text-muted-foreground">
          {m.settings_circle_access_visibility_description()}
        </p>
      </div>
      {#if everyones}
        <span
          class="flex h-9 shrink-0 items-center gap-2 rounded-md bg-secondary px-2.5 text-[13px] font-medium text-secondary-foreground"
        >
          <Globe class="size-3.5 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
          {m.circles_visibility_public()}
        </span>
      {:else}
        <VisibilitySelect {slug} />
      {/if}
    </div>
    <CircleJoinPolicyRow {slug} />
  </div>
</CircleSettingsPage>
