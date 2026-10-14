<script lang="ts">
  import type { CircleChatStreamRow } from "@reintersect/zero";
  import { useChatReadState } from "./chatReadState.svelte";

  interface Props {
    initialTeamId: string;
    initialRows: ReadonlyArray<CircleChatStreamRow>;
  }

  const { initialTeamId, initialRows }: Props = $props();

  // svelte-ignore state_referenced_locally
  let teamId = $state(initialTeamId);
  // svelte-ignore state_referenced_locally
  let rows = $state.raw(initialRows);

  const read = useChatReadState({
    teamId: () => teamId,
    rows: () => rows,
    keyOf: (entry) => entry.id,
  });

  export const markLatestRead = () => read.markLatestRead();
  export const setTeamId = (nextTeamId: string) => {
    teamId = nextTeamId;
  };
  export const setRows = (nextRows: ReadonlyArray<CircleChatStreamRow>) => {
    rows = nextRows;
  };
</script>
