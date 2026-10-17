<script lang="ts">
  import type { Snippet } from "svelte";

  interface FixtureRow {
    readonly memberId: string;
    readonly role: string;
  }

  interface Props {
    controller?: unknown;
    row: Snippet<[row: FixtureRow, divided: boolean]>;
  }

  const ROWS: ReadonlyArray<FixtureRow> = [{ memberId: "member-priya", role: "member" }];

  let { controller = $bindable(), row }: Props = $props();
</script>

{#each ROWS as item (item.memberId)}
  {@render row(item, false)}
{/each}
