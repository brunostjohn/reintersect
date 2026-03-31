<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { parseAsBoolean, parseAsStringLiteral, useQueryState } from "nuqs-svelte";
  import { PAGES } from "$lib/components/teams/EditModalContents.svelte";

  const isEditModalOpen = useQueryState("edit", parseAsBoolean.withDefault(false));
  const currentPage = useQueryState(
    "editPage",
    parseAsStringLiteral<keyof typeof PAGES>(
      Object.keys(PAGES) as (keyof typeof PAGES)[],
    ).withDefault("general"),
  );
  const popoverOpen = useQueryState("invite", parseAsBoolean.withDefault(false));
</script>

<Button
  onclick={() => {
    isEditModalOpen.current = true;
    currentPage.current = "members";
    popoverOpen.current = true;
  }}
>
  Add member
</Button>
