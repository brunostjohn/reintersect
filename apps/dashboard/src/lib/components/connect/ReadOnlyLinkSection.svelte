<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import { m } from "@reintersect/copy/messages";
  import {
    AlertDialog,
    Button,
    buttonVariants,
    copyTextToClipboard,
    Skeleton,
  } from "@reintersect/ui";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import CopyFeedbackButton from "$lib/components/copyFeedback/CopyFeedbackButton.svelte";
  import { eq } from "$lib/effect";
  import { ConnectRPCClient } from "./connectRpc";
  import { readOnlyLinkQueryOptions } from "./readOnlyLink";

  interface Props {
    connectionId: string;
    provider: ConnectChatProvider;
  }

  interface ProviderCopy {
    readonly body: () => string;
    readonly rotate: () => string;
  }

  const { connectionId, provider }: Props = $props();

  const PROVIDER_COPY: Record<ConnectChatProvider, ProviderCopy> = {
    slack: {
      body: m.connect_settings_read_only_body,
      rotate: m.connect_settings_rotate_confirm_body,
    },
    discord: {
      body: m.connect_settings_read_only_body_discord,
      rotate: m.connect_settings_rotate_confirm_body_discord,
    },
  };

  const titleId = $props.id();
  const queryClient = useQueryClient();

  let confirmOpen = $state(false);

  const link = createQuery(() => readOnlyLinkQueryOptions({ connectionId, enabled: true }));

  const rotate = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["connect", "rotateLink"],
      mutationFn: (id: string) =>
        Effect.gen(function* () {
          const client = yield* ConnectRPCClient;

          return yield* client.RotateLink({ connectionId: id });
        }).pipe(Effect.provide(ConnectRPCClient.Default)),
      onSuccess: (result, id) => {
        confirmOpen = false;
        queryClient.setQueryData(
          readOnlyLinkQueryOptions({ connectionId: id, enabled: true }).queryKey,
          result,
        );
      },
      onError: () => {
        toast.error(m.connect_settings_rotate_failed());
      },
    }),
  );
</script>

<section
  aria-labelledby={titleId}
  class="space-y-3 rounded-xl border border-muted-foreground/20 px-4 py-4 sm:px-5"
>
  <div class="space-y-1">
    <h2 id={titleId} class="text-sm font-medium">{m.connect_settings_read_only_title()}</h2>
    <p class="text-[13px] text-muted-foreground">{PROVIDER_COPY[provider].body()}</p>
  </div>

  {#if link.data}
    {@const url = link.data.readOnlyUrl}
    <div class="flex min-w-0 items-center gap-2 rounded-md border bg-muted/40 py-1 pl-3 pr-1">
      <code
        class="ph-no-capture min-w-0 flex-1 truncate text-[13px]"
        data-testid="connect-read-only-url"
      >
        {url}
      </code>
      <CopyFeedbackButton
        variant="ghost"
        size="sm"
        class="shrink-0"
        label={m.connect_settings_copy()}
        errorToast={m.connect_settings_copy_failed()}
        copy={() => copyTextToClipboard(url)}
      >
        {m.connect_settings_copy()}
      </CopyFeedbackButton>
    </div>
  {:else if link.isError}
    <div
      class="flex min-w-0 items-center justify-between gap-3 rounded-md border border-dashed py-1 pl-3 pr-1"
    >
      <p class="text-[13px] text-muted-foreground" role="alert">
        {m.connect_settings_read_only_load_failed()}
      </p>
      <Button
        variant="ghost"
        size="sm"
        class="shrink-0"
        disabled={link.isFetching}
        onclick={() => void link.refetch()}
      >
        {m.common_actions_retry()}
      </Button>
    </div>
  {:else}
    <div
      class="flex h-10 items-center rounded-md border bg-muted/40 px-3"
      role="status"
      aria-label={m.connect_settings_read_only_loading()}
      aria-busy="true"
    >
      <Skeleton class="h-3.5 w-3/4" />
    </div>
  {/if}

  <Button
    variant="ghost"
    size="sm"
    class="-ml-2 text-muted-foreground hover:text-foreground"
    onclick={() => (confirmOpen = true)}
  >
    <RefreshCw class="size-4" />
    {m.connect_settings_rotate()}
  </Button>
</section>

<AlertDialog.Root bind:open={confirmOpen}>
  <AlertDialog.Content escapeKeydownBehavior={rotate.isPending ? "ignore" : "close"}>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.connect_settings_rotate_confirm_title()}</AlertDialog.Title>
      <AlertDialog.Description>{PROVIDER_COPY[provider].rotate()}</AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={rotate.isPending}>
        {m.connect_settings_cancel()}
      </AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={rotate.isPending}
        onclick={() => rotate.mutate(connectionId)}
      >
        {#if rotate.isPending}
          <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
          {m.connect_settings_rotating()}
        {:else}
          {m.connect_settings_rotate()}
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
