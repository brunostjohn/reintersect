<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import EmailCell from "$lib/components/teams/membersTable/EmailCell.svelte";

  interface Props {
    email: string;
  }

  const { email }: Props = $props();
</script>

<Tooltip.Provider> <EmailCell {email} alwaysShowIcon /> </Tooltip.Provider>
