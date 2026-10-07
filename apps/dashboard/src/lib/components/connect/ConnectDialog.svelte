<script lang="ts">
  import type { ConnectBackfill, ConnectChatProvider } from "@reintersect/effect/schema";
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import ChatPeerGlyph from "@reintersect/connect-svelte/components/ChatPeerGlyph";
  import { m } from "@reintersect/copy/messages";
  import {
    Button,
    copyTextToClipboard,
    Dialog,
    Drawer,
    IsPhone,
    Label,
    ReintersectMark,
    Select,
  } from "@reintersect/ui";
  import { useZero } from "@reintersect/zero-svelte";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect, Schema } from "effect";
  import { watch } from "runed";
  import { toast } from "svelte-sonner";
  import { analytics } from "$lib/analytics";
  import { eq } from "$lib/effect";
  import { ConnectRPCClient } from "./connectRpc";
  import { useOfferedChatPaths } from "./useOfferedChatPaths.svelte";

  interface Props {
    open: boolean;
    teamId: string;
    connectionId?: string;
    onOpenChange: (open: boolean) => void;
  }

  interface InviteRequest {
    readonly teamId: string;
    readonly connectionId: string | undefined;
    readonly backfill: ConnectBackfill;
  }

  interface Invite {
    readonly connectionId: string;
    readonly inviteUrl: string;
  }

  interface ChatPathCopy {
    readonly title: () => string;
    readonly body: () => string;
  }

  const { open, teamId, connectionId, onOpenChange }: Props = $props();

  const NotExternalFailure = Schema.TaggedStruct("EffectQueryFailure", {
    failure: Schema.TaggedStruct("ConnectCircleNotExternalError", {}),
  });

  const CHAT_PATH_COPY: Record<ConnectChatProvider, ChatPathCopy> = {
    slack: {
      title: m.connect_settings_dialog_slack_title,
      body: m.connect_settings_dialog_slack_body,
    },
    discord: {
      title: m.connect_settings_dialog_discord_title,
      body: m.connect_settings_dialog_discord_body,
    },
  };

  const BACKFILL_OPTIONS: ReadonlyArray<ConnectBackfill> = ["none", "days30", "all"];
  const BACKFILL_LABELS: Record<ConnectBackfill, () => string> = {
    none: m.connect_settings_history_none,
    days30: m.connect_settings_history_days30,
    all: m.connect_settings_history_all,
  };

  const PENDING_WRITES_TIMEOUT_MS = 10_000;

  const isPhone = new IsPhone();
  const zero = useZero();
  const offered = useOfferedChatPaths(() => teamId);
  const historyId = $props.id();

  let backfill = $state<ConnectBackfill>("days30");
  let invite = $state.raw<Invite | null>(null);
  let copied = $state(false);
  let submitButton = $state<HTMLElement | null>(null);

  const create = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["connect", "invite"],
      mutationFn: (request: InviteRequest) =>
        Effect.gen(function* () {
          const client = yield* ConnectRPCClient;

          if (request.connectionId !== undefined) {
            const { url } = yield* client.CreateInvite({ connectionId: request.connectionId });

            return { connectionId: request.connectionId, inviteUrl: url };
          }

          yield* Effect.promise((signal) =>
            zero
              .waitForServerMutations({ signal, timeoutMs: PENDING_WRITES_TIMEOUT_MS })
              .catch(() => undefined),
          );

          return yield* client.CreateConnection({
            teamId: request.teamId,
            backfill: request.backfill,
          });
        }).pipe(Effect.provide(ConnectRPCClient.Default)),
      onSuccess: (result) => {
        invite = { connectionId: result.connectionId, inviteUrl: result.inviteUrl };
      },
      onError: (error, request) => {
        if (Schema.is(NotExternalFailure)(error)) {
          toast.error(m.connect_settings_not_external_failed());
          return;
        }

        toast.error(
          request.connectionId === undefined
            ? m.connect_settings_create_failed()
            : m.connect_settings_invite_failed(),
        );
      },
    }),
  );

  const title = $derived(
    invite ? m.connect_settings_dialog_created_title() : m.connect_settings_dialog_title(),
  );
  const description = $derived(
    invite ? m.connect_settings_dialog_created_body() : m.connect_settings_dialog_description(),
  );

  const copyInvite = async (current: Invite) => {
    try {
      await copyTextToClipboard(current.inviteUrl);
      copied = true;
      analytics.capture("connect_invite_link_copied", {
        target_connection_id: current.connectionId,
      });
    } catch {
      toast.error(m.connect_settings_copy_failed());
    }
  };

  const focusPrimaryAction = (event: Event) => {
    if (submitButton === null) return;

    event.preventDefault();
    submitButton.focus();
  };

  const chooseBackfill = (next: string) => {
    const option = BACKFILL_OPTIONS.find((candidate) => candidate === next);
    if (option !== undefined) backfill = option;
  };

  watch(
    () => open,
    (isOpen) => {
      if (!isOpen) return;

      backfill = "days30";
      invite = null;
      copied = false;
      create.reset();
    },
  );
</script>

{#if isPhone.current}
  <Drawer.Root {open} {onOpenChange} fixed repositionInputs={false}>
    <Drawer.Content
      class="max-h-[90dvh] overflow-clip border-0"
      onOpenAutoFocus={focusPrimaryAction}
    >
      <Drawer.Header class="shrink-0 text-left">
        <Drawer.Title>{title}</Drawer.Title>
        <Drawer.Description>{description}</Drawer.Description>
      </Drawer.Header>
      <div class="min-h-0 overflow-y-auto px-4 pb-6 pt-1">
        {@render content()}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root {open} {onOpenChange}>
    <Dialog.Content class="max-w-lg" onOpenAutoFocus={focusPrimaryAction}>
      <Dialog.Header>
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Description>{description}</Dialog.Description>
      </Dialog.Header>
      {@render content()}
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#snippet path(glyph: ConnectChatProvider | "reintersect", heading: string, body: string)}
  <li class="flex gap-3 px-3 py-3">
    <span
      class="flex size-7 shrink-0 items-center justify-center rounded-full border border-border/70 bg-background"
    >
      {#if glyph === "reintersect"}
        <ReintersectMark class="size-3" />
      {:else}
        <ChatPeerGlyph provider={glyph} class="size-3.5" />
      {/if}
    </span>
    <span class="min-w-0 space-y-0.5">
      <span class="block text-sm font-medium">{heading}</span>
      <span class="block text-[13px] text-muted-foreground">{body}</span>
    </span>
  </li>
{/snippet}

{#snippet content()}
  {#if invite}
    {@const current = invite}
    <div class="space-y-4">
      <div class="rounded-md border bg-muted/40 p-3">
        <code class="ph-no-capture block break-all text-[13px]" data-testid="connect-invite-url">
          {current.inviteUrl}
        </code>
      </div>
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onclick={() => onOpenChange(false)}>
          {m.connect_settings_done()}
        </Button>
        <Button
          class="bg-brand-600 text-white hover:bg-brand-700"
          onclick={() => void copyInvite(current)}
        >
          {#if copied}
            <Check class="size-4" />
            {m.connect_settings_copied()}
          {:else}
            <Copy class="size-4" />
            {m.connect_settings_copy_link()}
          {/if}
        </Button>
      </div>
    </div>
  {:else}
    <form
      class="space-y-5"
      onsubmit={(event) => {
        event.preventDefault();
        create.mutate({ teamId, connectionId, backfill });
      }}
    >
      <ul class="divide-y divide-border/70 rounded-xl border border-border/70 bg-muted/30">
        {@render path(
          "reintersect",
          m.connect_settings_dialog_reintersect_title(),
          m.connect_settings_dialog_reintersect_body(),
        )}
        {#each offered.paths as provider (provider)}
          {@render path(provider, CHAT_PATH_COPY[provider].title(), CHAT_PATH_COPY[provider].body())}
        {/each}
      </ul>

      {#if connectionId === undefined}
        <div class="space-y-1.5">
          <Label for={historyId} class="text-sm font-medium">
            {m.connect_settings_history_label()}
          </Label>
          <Select.Root type="single" value={backfill} onValueChange={chooseBackfill}>
            <Select.Trigger id={historyId} class="w-full sm:w-56">
              {BACKFILL_LABELS[backfill]()}
            </Select.Trigger>
            <Select.Content>
              {#each BACKFILL_OPTIONS as option (option)}
                <Select.Item value={option}>{BACKFILL_LABELS[option]()}</Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
          <p class="text-[13px] text-muted-foreground">{offered.copy.historyHint()}</p>
        </div>
      {/if}

      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          disabled={create.isPending}
          onclick={() => onOpenChange(false)}
        >
          {m.connect_settings_cancel()}
        </Button>
        <Button
          bind:ref={submitButton}
          type="submit"
          class="bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80"
          disabled={create.isPending}
        >
          {#if create.isPending}
            <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
            {m.connect_settings_dialog_creating()}
          {:else}
            {m.connect_settings_dialog_submit()}
          {/if}
        </Button>
      </div>
    </form>
  {/if}
{/snippet}
