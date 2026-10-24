<script lang="ts">
  import type { ModelShareReserve } from "@reintersect/effect/schema";
  import { untrack } from "svelte";
  import { AccountSharing } from "./accountSharing.svelte";
  import SharePoolDialog from "./SharePoolDialog.svelte";

  interface Props {
    authId?: string | null;
    reservePercent?: ModelShareReserve;
  }

  const { authId = null, reservePercent }: Props = $props();

  const sharing = new AccountSharing();

  untrack(() => {
    if (authId !== null && reservePercent !== undefined)
      sharing.openReserve(authId, reservePercent);
    else sharing.openShare(authId);
  });
</script>

<SharePoolDialog {sharing} />
