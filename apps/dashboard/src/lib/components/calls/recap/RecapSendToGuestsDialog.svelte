<script lang="ts">
  import type { RecapGuest } from "./recapGuests";
  import Send from "@lucide/svelte/icons/send";
  import { m } from "@reintersect/copy/messages";
  import { Button, Checkbox, cn, Dialog, Drawer, IsPhone } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import { watch } from "runed";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";
  import { formatCallStart } from "$lib/components/calls/stage/callTime";

  interface Props {
    open?: boolean;
    guests: readonly RecapGuest[];
    pending: boolean;
    nowMs?: number;
    onSend: (inviteIds: readonly string[]) => void;
  }

  let { open = $bindable(false), guests, pending, nowMs = Date.now(), onSend }: Props = $props();

  const uid = $props.id();
  const isPhone = new IsPhone();

  let selected = $state<readonly string[]>([]);

  watch(
    () => open,
    (opened) => {
      if (!opened) return;

      selected = Array.filterMap(guests, ({ inviteId, sentAt }) =>
        sentAt === null ? Option.some(inviteId) : Option.none(),
      );
    },
  );

  const toggle = (inviteId: string, checked: boolean) => {
    selected = checked
      ? Array.append(selected, inviteId)
      : Array.filter(selected, (id) => id !== inviteId);
  };
</script>

{#snippet guestList(phone: boolean)}
  <ul class="-mx-2 flex max-h-72 flex-col overflow-y-auto overscroll-contain">
    {#each guests as guest (guest.inviteId)}
      {@const id = `${uid}-${guest.inviteId}`}
      <li
        class={cn(
          "flex items-center gap-3 rounded-md px-2 transition-colors duration-150 hover:bg-muted/50",
          phone ? "min-h-14 py-2" : "min-h-12 py-1.5",
        )}
      >
        <Checkbox
          {id}
          checked={selected.includes(guest.inviteId)}
          disabled={pending}
          onCheckedChange={(checked) => toggle(guest.inviteId, checked)}
        />
        <label for={id} class="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-sm font-medium leading-5">{guest.name}</span>
            {#if guest.name !== guest.email}
              <span class="truncate text-[13px] leading-5 text-muted-foreground"
                >{guest.email}</span
              >
            {/if}
          </span>
          {#if guest.sentAt !== null}
            <span class="shrink-0 text-[13px] leading-5 tabular-nums text-muted-foreground">
              {m.calls_recap_send_sent_at({ time: formatCallStart(guest.sentAt, nowMs) })}
            </span>
          {/if}
        </label>
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet sendButton(className: string)}
  <Button
    class={cn("gap-2 bg-brand-600 text-white hover:bg-brand-700", className)}
    disabled={pending || selected.length === 0}
    aria-busy={pending || undefined}
    onclick={() => onSend(selected)}
  >
    <span class="flex size-4 shrink-0 items-center justify-center">
      {#if pending}
        <CallSpinner />
      {:else}
        <Send />
      {/if}
    </span>
    {m.calls_recap_send_submit()}
  </Button>
{/snippet}

{#snippet statusLine()}
  <p class="sr-only" role="status">
    {#if pending}
      {m.calls_recap_send_sending()}
    {/if}
  </p>
{/snippet}

{#if isPhone.current}
  <Drawer.Root bind:open fixed repositionInputs={false}>
    <Drawer.Content class="max-h-[85dvh] overflow-hidden">
      <Drawer.Header class="text-left">
        <Drawer.Title>{m.calls_recap_send_title()}</Drawer.Title>
        <Drawer.Description>{m.calls_recap_send_hint()}</Drawer.Description>
      </Drawer.Header>

      <div class="flex min-w-0 flex-col gap-4 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {@render guestList(true)}
        {@render sendButton("h-10 w-full")}
        {@render statusLine()}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root bind:open>
    <Dialog.Content>
      <Dialog.Header class="pb-1">
        <Dialog.Title>{m.calls_recap_send_title()}</Dialog.Title>
        <Dialog.Description>{m.calls_recap_send_hint()}</Dialog.Description>
      </Dialog.Header>

      {@render guestList(false)}

      <Dialog.Footer class="gap-2 sm:space-x-0">
        <Button variant="outline" onclick={() => (open = false)}>
          {m.common_actions_cancel()}
        </Button>
        {@render sendButton("")}
      </Dialog.Footer>
      {@render statusLine()}
    </Dialog.Content>
  </Dialog.Root>
{/if}
