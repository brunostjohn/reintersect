<script lang="ts">
  import type { AppEnvVar } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, Button } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { AppsRPCClient, eq } from "$lib/effect";
  import { appsFailureLine } from "./appFailures";
  import { ENVIRONMENT_LABELS } from "./appLabels";

  interface Props {
    appId: string;
    variable: AppEnvVar;
    onClose: () => void;
    onDeleted: () => void;
  }

  const { appId, variable, onClose, onDeleted }: Props = $props();

  const remove = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* AppsRPCClient;

        return yield* client.DeleteAppEnvVar({
          appId,
          environment: variable.environment,
          key: variable.key,
        });
      }),
      onSuccess: () => onDeleted(),
    }),
  );

  const failure = $derived(
    remove.isError ? appsFailureLine(remove.error, m.apps_env_delete_failed()) : null,
  );
</script>

<AlertDialog.Root
  open
  onOpenChange={(open) => {
    if (open || remove.isPending) return;

    onClose();
  }}
>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>
        {m.apps_env_delete_title({
          key: variable.key,
          environment: ENVIRONMENT_LABELS[variable.environment](),
        })}
      </AlertDialog.Title>
      <AlertDialog.Description>{m.apps_env_delete_description()}</AlertDialog.Description>
    </AlertDialog.Header>
    {#if failure}
      <p class="text-sm text-destructive" role="alert">{failure}</p>
    {/if}
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={remove.isPending}
        >{m.common_actions_cancel()}</AlertDialog.Cancel
      >
      <Button
        variant="destructive"
        disabled={remove.isPending}
        onclick={() => remove.mutate(undefined)}
      >
        {#if remove.isPending}
          <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
          {m.common_status_deleting()}
        {:else}
          {m.apps_env_delete_confirm()}
        {/if}
      </Button>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
