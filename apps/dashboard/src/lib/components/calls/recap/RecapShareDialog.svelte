<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import Copy from "@lucide/svelte/icons/copy";
  import Globe from "@lucide/svelte/icons/globe";
  import Link from "@lucide/svelte/icons/link";
  import Link2Off from "@lucide/svelte/icons/link-2-off";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Dialog, Drawer, Input, IsPhone } from "@reintersect/ui";
  import { untrack } from "svelte";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";

  interface Props {
    open?: boolean;
    link: string | null;
    pending: "create" | "stop" | null;
    onCreate: () => void;
    onStop: () => void;
    onCopy: (link: string) => void;
  }

  let { open = $bindable(false), link, pending, onCreate, onStop, onCopy }: Props = $props();

  const isPhone = new IsPhone();

  let linkInput = $state<HTMLInputElement | null>(null);
  let handingOff = $state(false);

  const focusLink = (event: Event) => {
    if (linkInput === null) return;

    event.preventDefault();
    linkInput.focus();
  };

  const takeFocusAfterHandOff: Attachment<HTMLElement> = (node) => {
    const active = document.activeElement;
    const lost =
      active === null || active === document.body || active.getAttribute("role") === "dialog";

    if (!(lost && untrack(() => handingOff))) return;

    handingOff = false;
    node.focus();
  };

  const handOff = (run: () => void) => {
    handingOff = true;
    run();
  };
</script>

{#snippet accessRow()}
  <div class="flex min-w-0 flex-1 gap-3">
    <span class="flex h-5 shrink-0 items-center" aria-hidden="true">
      {#if link}
        <Globe class="size-4" />
      {:else}
        <Lock class="size-4 text-muted-foreground" />
      {/if}
    </span>
    <div class="flex min-w-0 flex-col gap-0.5">
      <p class="text-sm font-medium leading-5">
        {link ? m.calls_recap_share_on_title() : m.calls_recap_share_off_title()}
      </p>
      <p class="text-[13px] leading-snug text-muted-foreground">
        {link ? m.calls_recap_share_on_hint() : m.calls_recap_share_off_hint()}
      </p>
    </div>
  </div>
{/snippet}

{#snippet createButton(className: string)}
  <Button
    class={cn("gap-2 bg-brand-600 text-white hover:bg-brand-700", className)}
    disabled={pending === "create"}
    aria-busy={pending === "create" || undefined}
    onclick={() => handOff(onCreate)}
    {@attach takeFocusAfterHandOff}
  >
    <span class="flex size-4 shrink-0 items-center justify-center">
      {#if pending === "create"}
        <CallSpinner />
      {:else}
        <Link />
      {/if}
    </span>
    {m.calls_recap_share_create()}
  </Button>
{/snippet}

{#snippet stopButton(className: string)}
  <Button
    variant="outline"
    class={cn(
      "gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive dark:text-red-400 dark:hover:text-red-400",
      className,
    )}
    disabled={pending === "stop"}
    aria-busy={pending === "stop" || undefined}
    onclick={() => handOff(onStop)}
  >
    <span class="flex size-4 shrink-0 items-center justify-center">
      {#if pending === "stop"}
        <CallSpinner />
      {:else}
        <Link2Off />
      {/if}
    </span>
    {m.calls_recap_share_stop()}
  </Button>
{/snippet}

{#snippet linkField(url: string, phone: boolean)}
  <div class="flex items-center gap-2">
    <Input
      bind:ref={linkInput}
      value={url}
      readonly
      aria-label={m.calls_recap_share_link_label()}
      class={cn("min-w-0 flex-1 font-mono", phone ? "h-10 text-base" : "h-9 text-[13px]")}
      onfocus={(event) => event.currentTarget.select()}
    />
    <Button
      variant="outline"
      class={cn("shrink-0 gap-2", phone ? "h-10" : "h-9 px-3")}
      disabled={pending === "stop"}
      onclick={() => onCopy(url)}
      {@attach takeFocusAfterHandOff}
    >
      <Copy />
      {m.common_actions_copy()}
    </Button>
  </div>
{/snippet}

{#snippet statusLine()}
  <p class="sr-only" role="status">
    {#if pending === "create"}
      {m.calls_recap_share_creating()}
    {:else if pending === "stop"}
      {m.calls_recap_share_stopping()}
    {/if}
  </p>
{/snippet}

{#if isPhone.current}
  <Drawer.Root bind:open fixed repositionInputs={false}>
    <Drawer.Content class="max-h-[85dvh] overflow-hidden">
      <Drawer.Header class="text-left">
        <Drawer.Title>{m.calls_recap_share_title()}</Drawer.Title>
        <Drawer.Description class="sr-only">{m.calls_recap_share_description()}</Drawer.Description>
      </Drawer.Header>

      <div class="flex min-w-0 flex-col gap-4 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {@render accessRow()}
        {#if link}
          {@render linkField(link, true)}
          {@render stopButton("mt-1 h-10 w-full")}
        {:else}
          {@render createButton("mt-1 h-10 w-full")}
        {/if}
        {@render statusLine()}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root bind:open>
    <Dialog.Content onOpenAutoFocus={focusLink}>
      <Dialog.Header class="pb-1">
        <Dialog.Title>{m.calls_recap_share_title()}</Dialog.Title>
        <Dialog.Description class="sr-only">{m.calls_recap_share_description()}</Dialog.Description>
      </Dialog.Header>

      <div class="flex min-w-0 flex-col gap-4">
        <div class="flex items-center gap-4">
          {@render accessRow()}
          {#if link}
            {@render stopButton("h-9 px-3")}
          {:else}
            {@render createButton("h-9 px-3")}
          {/if}
        </div>
        {#if link}
          {@render linkField(link, false)}
        {/if}
        {@render statusLine()}
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}
