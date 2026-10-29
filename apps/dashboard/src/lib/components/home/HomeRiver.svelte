<script lang="ts">
  import type { HomeRiverGroup, HomeRiverGroupId } from "./homeRiver";
  import { m } from "@reintersect/copy/messages";
  import ActivityRow from "$lib/components/activity/ActivityRow.svelte";
  import { activityPageHref } from "$lib/components/activity/activityHref";
  import HomeSection from "./HomeSection.svelte";

  interface Props {
    groups: ReadonlyArray<HomeRiverGroup>;
  }

  const { groups }: Props = $props();

  const TITLES: Readonly<Record<HomeRiverGroupId, () => string>> = {
    now: m.home_river_now,
    earlier: m.home_river_earlier,
  };

  const itemHref = (id: string) => `/activity?item=${encodeURIComponent(id)}`;
</script>

{#each groups as group (group.id)}
  <HomeSection title={TITLES[group.id]()}>
    <ul class="flex flex-col gap-0.5" data-home-river={group.id}>
      {#each group.entries as entry (entry.id)}
        <li>
          <ActivityRow {entry} href={activityPageHref(entry) ?? itemHref(entry.id)} />
        </li>
      {/each}
    </ul>
  </HomeSection>
{/each}
