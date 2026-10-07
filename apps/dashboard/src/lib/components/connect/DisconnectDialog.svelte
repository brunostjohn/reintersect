<script lang="ts">
  import type { ConnectSettingsPeer } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, buttonVariants } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect, Match } from "effect";
  import { toast } from "svelte-sonner";
  import { eq } from "$lib/effect";
  import { ConnectRPCClient } from "./connectRpc";

  interface Props {
    open: boolean;
    peer: Pick<ConnectSettingsPeer, "id" | "connectionId" | "kind" | "displayName">;
    onOpenChange: (open: boolean) => void;
  }

  const { open, peer, onOpenChange }: Props = $props();

  const disconnect = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["connect", "disconnect"],
      mutationFn: ({ connectionId, id }: Pick<ConnectSettingsPeer, "id" | "connectionId">) =>
        Effect.gen(function* () {
          const client = yield* ConnectRPCClient;

          return yield* client.Disconnect({ connectionId, peerId: id });
        }).pipe(Effect.provide(ConnectRPCClient.Default)),
      onSuccess: () => {
        toast.success(m.connect_settings_disconnected({ workspace: peer.displayName }));
        onOpenChange(false);
      },
      onError: () => {
        toast.error(m.connect_settings_disconnect_failed({ workspace: peer.displayName }));
      },
    }),
  );

  const body = $derived(
    Match.value(peer.kind).pipe(
      Match.when("slack", () =>
        m.connect_settings_disconnect_body_slack({ workspace: peer.displayName }),
      ),
      Match.when("discord", () =>
        m.connect_settings_disconnect_body_discord({ workspace: peer.displayName }),
      ),
      Match.when("reintersect", () =>
        m.connect_settings_disconnect_body_reintersect({ workspace: peer.displayName }),
      ),
      Match.exhaustive,
    ),
  );
</script>

<AlertDialog.Root {open} {onOpenChange}>
  <AlertDialog.Content escapeKeydownBehavior={disconnect.isPending ? "ignore" : "close"}>
    <AlertDialog.Header>
      <AlertDialog.Title>
        {m.connect_settings_disconnect_title({ workspace: peer.displayName })}
      </AlertDialog.Title>
      <AlertDialog.Description>{body}</AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={disconnect.isPending}>
        {m.connect_settings_cancel()}
      </AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={disconnect.isPending}
        onclick={() => disconnect.mutate(peer)}
      >
        {#if disconnect.isPending}
          <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
          {m.connect_settings_disconnecting()}
        {:else}
          {m.connect_settings_disconnect_confirm()}
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
