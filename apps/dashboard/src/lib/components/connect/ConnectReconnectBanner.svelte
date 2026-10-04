<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import Link2 from "@lucide/svelte/icons/link-2";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { analytics } from "$lib/analytics";
  import { writePendingTextToClipboard } from "$lib/clipboard";
  import { eq, ReintersectClientRuntime } from "$lib/effect";
  import { ConnectRPCClient } from "./connectRpc";
  import { useReconnectInvite } from "./reconnectInvite.svelte";

  interface Props {
    teamId: string | undefined;
    class?: string;
  }

  interface PendingInviteCopy {
    readonly connectionId: string;
    readonly url: Promise<string>;
  }

  const { teamId, class: className }: Props = $props();

  const titleId = $props.id();
  const invite = useReconnectInvite(() => teamId);

  let copiedUrl = $state<string | null>(null);

  const mintInviteUrl = (connectionId: string) =>
    Effect.gen(function* () {
      const client = yield* ConnectRPCClient;

      const { url } = yield* client.CreateInvite({ connectionId });

      return url;
    }).pipe(Effect.provide(ConnectRPCClient.Default));

  const copy = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["connect", "reconnectInvite"],
      mutationFn: ({ url }: PendingInviteCopy) =>
        Effect.tryPromise(() => writePendingTextToClipboard(url).then(() => url)),
      onSuccess: (url, { connectionId }) => {
        copiedUrl = url;
        analytics.capture("connect_invite_link_copied", { target_connection_id: connectionId });
      },
      onError: () => {
        toast.error(m.connect_import_banner_copy_failed());
      },
    }),
  );

  const copyInvite = (connectionId: string) =>
    copy.mutate({
      connectionId,
      url:
        copiedUrl === null
          ? ReintersectClientRuntime.runPromise(mintInviteUrl(connectionId))
          : Promise.resolve(copiedUrl),
    });
</script>

{#snippet copyLabel()}
  {#if copy.isPending}
    <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
    {m.connect_import_banner_creating()}
  {:else if copiedUrl !== null}
    <Check class="size-4" aria-hidden="true" />
    {m.connect_import_banner_copied()}
  {:else}
    <Copy class="size-4" aria-hidden="true" />
    {m.connect_import_banner_copy()}
  {/if}
{/snippet}

{#if invite.connectionId}
  {@const connectionId = invite.connectionId}
  <section
    aria-labelledby={titleId}
    class={[
      "relative flex flex-col gap-3 rounded-xl border border-border/70 px-4 py-3.5 pr-10 sm:px-5",
      className,
    ]}
    data-testid="connect-reconnect-banner"
  >
    <div class="flex min-w-0 items-start gap-2.5">
      <Link2 class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div class="min-w-0 space-y-0.5">
        <h2 id={titleId} class="text-sm font-medium">{m.connect_import_banner_title()}</h2>
        <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
          {m.connect_import_banner_body()}
        </p>
      </div>
    </div>

    {#if copiedUrl === null}
      <Button
        variant="outline"
        size="sm"
        class="w-fit"
        disabled={copy.isPending}
        onclick={() => copyInvite(connectionId)}
      >
        {@render copyLabel()}
      </Button>
    {:else}
      <div class="flex min-w-0 items-center gap-2 rounded-md border bg-muted/40 py-1 pl-3 pr-1">
        <code
          class="ph-no-capture min-w-0 flex-1 truncate text-[13px]"
          data-testid="connect-reconnect-url"
        >
          {copiedUrl}
        </code>
        <Button
          variant="ghost"
          size="sm"
          class="shrink-0"
          disabled={copy.isPending}
          onclick={() => copyInvite(connectionId)}
        >
          {@render copyLabel()}
        </Button>
      </div>
    {/if}

    <button
      type="button"
      class="absolute top-2.5 right-2.5 flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={m.connect_import_banner_dismiss()}
      onclick={invite.dismiss}
    >
      <X class="size-4" aria-hidden="true" />
    </button>
  </section>
{/if}
