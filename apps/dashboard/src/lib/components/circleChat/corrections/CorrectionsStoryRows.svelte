<script lang="ts">
  import type { ChatRow } from "$lib/components/circleChat/types";
  import { onMount } from "svelte";
  import MachineStoryRows from "$lib/components/circleChat/machine/MachineStoryRows.svelte";
  import { messageCorrectionTarget } from "./correctionOptions";
  import { provideConversationCorrections } from "./corrections.svelte";

  interface Props {
    teamId: string;
    rows: ReadonlyArray<ChatRow>;
    unfileOnMount?: string | null;
  }

  const { teamId, rows, unfileOnMount = null }: Props = $props();

  const corrections = provideConversationCorrections(() => teamId);

  onMount(() => {
    const row = rows.find(
      (candidate) => candidate.kind === "message" && candidate.messageId === unfileOnMount,
    );
    if (row?.kind !== "message") return;

    const target = messageCorrectionTarget(row);
    if (target.kind !== "filed") return;

    corrections.unfile({ messageIds: [row.messageId], from: target.conversation });
  });
</script>

<MachineStoryRows {rows} />
