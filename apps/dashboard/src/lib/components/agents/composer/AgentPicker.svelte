<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { HarnessKind } from "./types";
  import { HARNESS_MODEL_PROVIDER } from "@reintersect/effect/schema";
  import { watch } from "runed";
  import { useModelProviderGate } from "$lib/components/agents/hooks/useModelProviderGate.svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { ConnectProviderDialog } from "$lib/components/ui/settings/parts/agents/connect";
  import { LastAgentKindStore } from "$lib/preferences/agentModel.svelte";
  import AgentMenu from "./AgentMenu.svelte";
  import { agentAvailability } from "./agentKind";

  interface Props {
    selected: ConversationType;
    onChange: (kind: ConversationType) => void;
  }

  const { selected, onChange }: Props = $props();

  const auth = useAuthContext();
  const providers = useModelProviderGate();
  const lastAgentKind = new LastAgentKindStore(auth.userId);

  let connectKind = $state<HarnessKind>();
  let connectOpen = $state(false);
  let awaitingConnection = $state(false);

  const availability = $derived(
    agentAvailability({ connected: providers.connectedProviders, stale: providers.staleProviders }),
  );
  const connectProvider = $derived(
    connectKind === undefined ? undefined : HARNESS_MODEL_PROVIDER[connectKind],
  );

  const select = (kind: ConversationType) => {
    awaitingConnection = false;
    lastAgentKind.set(kind);
    onChange(kind);
  };

  const connect = (kind: HarnessKind) => {
    connectKind = kind;
    awaitingConnection = true;
    connectOpen = true;
  };

  watch([() => onChange, () => availability], ([apply, next]) => {
    if (awaitingConnection && connectKind !== undefined && next[connectKind] === "ready") {
      awaitingConnection = false;
      lastAgentKind.set(connectKind);
    }

    apply(lastAgentKind.resolve(next));
  });
</script>

<AgentMenu {selected} {availability} onSelect={select} onConnect={connect} />

<ConnectProviderDialog provider={connectProvider} bind:open={connectOpen} />
