<script lang="ts">
  import type { CallIntentState } from "./callIntent.svelte";
  import { m } from "@reintersect/copy/messages";
  import { Tooltip } from "@reintersect/ui";
  import CallActionButton from "./CallActionButton.svelte";

  interface Props {
    enabled?: boolean;
    label?: string;
    live?: boolean;
    onRequest: (options: { skipPreview: boolean }) => void;
  }

  const {
    enabled = true,
    label = m.calls_action_start(),
    live = false,
    onRequest,
  }: Props = $props();

  const intent = {
    get enabled() {
      return enabled;
    },
    get label() {
      return label;
    },
    get live() {
      return live;
    },
    ready: true,
    pending: false,
    schedule: () => undefined,
    calls: {
      primary: null,
      liveCall: undefined,
      joinableScheduled: undefined,
      nextScheduled: undefined,
      nowMs: 0,
      copyLink: () => Promise.resolve(),
    },
    request: (options: { skipPreview: boolean }) => {
      onRequest(options);

      return Promise.resolve();
    },
  } as unknown as CallIntentState;
</script>

<Tooltip.Provider>
  <CallActionButton {intent} />
</Tooltip.Provider>
