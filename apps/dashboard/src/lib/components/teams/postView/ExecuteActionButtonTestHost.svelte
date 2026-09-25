<!-- i18n-ignore-file: unit test host fixture -->
<script lang="ts">
  import type { ExecuteIntentState } from "./executeIntent.svelte";
  import { Tooltip } from "@reintersect/ui";
  import ExecuteActionButton from "./ExecuteActionButton.svelte";

  interface Props {
    blockedReason?: string;
    pending?: boolean;
    onRequest: (options: { skipDialog: boolean }) => void;
  }

  const { blockedReason, pending = false, onRequest }: Props = $props();

  const intent = {
    enabled: true,
    label: "Execute with agent",
    get blockedReason() {
      return blockedReason;
    },
    get pending() {
      return pending;
    },
    request: (options: { skipDialog: boolean }) => {
      onRequest(options);

      return Promise.resolve();
    },
  } as unknown as ExecuteIntentState;
</script>

<Tooltip.Provider>
  <ExecuteActionButton {intent} />
</Tooltip.Provider>
