<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PlaygroundCurrentVersion, PlaygroundVersionOption } from "./playgroundVersions";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { AppInstallsRPCClient, eq } from "$lib/effect";
  import DevVersionPicker from "./DevVersionPicker.svelte";
  import { playgroundQueryRoot } from "./playgroundQueries";

  interface Props {
    children?: Snippet;
    installId: string;
    current: PlaygroundCurrentVersion;
    versions: readonly PlaygroundVersionOption[];
    linkedVersionId?: string;
  }

  const { children, installId, current, versions, linkedVersionId }: Props = $props();

  const queryClient = useQueryClient();

  const switchVersion = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (versionId: string) {
        const client = yield* AppInstallsRPCClient;

        return yield* client.SwitchDevInstallVersion({ installId, versionId });
      }),
      onSuccess: () => queryClient.invalidateQueries({ queryKey: playgroundQueryRoot }),
    }),
  );
</script>

<DevVersionPicker
  {children}
  {current}
  {versions}
  {linkedVersionId}
  switching={switchVersion.isPending}
  failed={switchVersion.isError}
  onSwitch={(versionId) => switchVersion.mutate(versionId)}
/>
