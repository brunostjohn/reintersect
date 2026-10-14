<script lang="ts">
  import { providePresence } from "./context";
  import PresenceStatusSync from "./PresenceStatusSync.svelte";

  const presence = providePresence();
</script>

<PresenceStatusSync />

<output
  data-testid="presence"
  data-mine={presence.myPresence}
  data-silences-rings={presence.silencesAlert(true)}
  data-teammate={presence.presenceOf("member-ada")}
></output>
