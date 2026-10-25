<script lang="ts">
  import type { Snippet } from "svelte";
  import { untrack } from "svelte";
  import { on } from "svelte/events";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { provideStagedUploader } from "./stagedUploader.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const auth = useAuthContext();
  const uploader = provideStagedUploader();

  const holdUnload = (event: BeforeUnloadEvent) => {
    if (uploader.workerCanFinish()) return;

    event.preventDefault();
    event.returnValue = "";
  };

  $effect(() => {
    if (uploader.uploading || uploader.unsaved) return on(window, "beforeunload", holdUnload);
  });

  $effect(() => {
    auth.memberId;
    auth.orgId;
    untrack(() => uploader.resume());

    return () => uploader.clear();
  });
</script>

{@render children()}
