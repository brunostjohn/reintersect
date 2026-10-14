<script lang="ts">
  import type { NamedPeopleSignal } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, useIsPhone } from "@reintersect/ui";
  import PersonMenuItems from "$lib/components/ui/sidebar/people/PersonMenuItems.svelte";
  import { usePersonMuteState, usePersonReadState } from "$lib/hooks";

  interface Props {
    signal: NamedPeopleSignal;
    keepFocus: (event: Event) => void;
  }

  const { signal, keepFocus }: Props = $props();

  const phone = useIsPhone();
  const conversation = $derived(signal.person.fromConversations[0]);
  const readState = usePersonReadState(() => ({ personId: signal.personId, conversation }));
  const muteState = usePersonMuteState(() => ({ personId: signal.personId, conversation }));
</script>

<DropdownContextMenu.Content
  mobileAccessibleLabel={m.common_a11y_actions_for({ name: signal.name })}
  onCloseAutoFocus={(event) => {
    if (!phone.current) keepFocus(event);
  }}
>
  <PersonMenuItems personId={signal.personId} {readState} {muteState} />
</DropdownContextMenu.Content>
