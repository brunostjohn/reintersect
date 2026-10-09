<script module lang="ts">
  export interface ShareLinkDialogCopy {
    title: string;
    description: string;
    offTitle: string;
    offHint: string;
    onTitle: string;
    onHint: string;
    linkLabel: string;
    create: string;
    creating: string;
    stop: string;
    stopping?: string;
    updating?: string;
  }

  export interface ShareLinkDialogFailure {
    title: string;
    hint: string;
    onRetry: () => void;
  }
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import Globe from "@lucide/svelte/icons/globe";
  import Link from "@lucide/svelte/icons/link";
  import Link2Off from "@lucide/svelte/icons/link-2-off";
  import Lock from "@lucide/svelte/icons/lock";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Dialog, Drawer, Input, IsPhone, Skeleton, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";
  import LabeledCopyButton from "./LabeledCopyButton.svelte";

  interface Props {
    open?: boolean;
    link: string | null;
    pending: "create" | "stop" | "update" | null;
    copy: ShareLinkDialogCopy;
    canCreate?: boolean;
    canStop?: boolean;
    loading?: boolean;
    failure?: ShareLinkDialogFailure;
    onCreate: () => void;
    onStop: () => void;
    onCopy: (link: string) => Promise<void> | void;
    children?: Snippet;
  }

  let {
    open = $bindable(false),
    link,
    pending,
    copy,
    canCreate = true,
    canStop = true,
    loading = false,
    failure,
    onCreate,
    onStop,
    onCopy,
    children,
  }: Props = $props();

  const uid = $props.id();
  const isPhone = new IsPhone();

  const showStop = $derived(!(loading || failure) && Boolean(link) && canStop);
  const showCreate = $derived(!(loading || failure || link) && canCreate);
  const access = $derived.by(() => {
    if (failure) return { title: failure.title, hint: failure.hint };
    if (link) return { title: copy.onTitle, hint: copy.onHint };

    return { title: copy.offTitle, hint: copy.offHint };
  });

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

  const expectHandOff = () => {
    handingOff = true;
  };

  const handOff = (run: () => void) => {
    handingOff = true;
    run();
  };
</script>

{#snippet accessRow()}
  <div class="flex min-w-0 flex-1 gap-3">
    <span class="flex h-5 shrink-0 items-center" aria-hidden="true">
      {#if loading}
        <Skeleton class="size-4 rounded-sm" />
      {:else if failure}
        <CircleAlert class="size-4 text-destructive dark:text-red-400" />
      {:else if link}
        <Globe class="size-4" />
      {:else}
        <Lock class="size-4 text-muted-foreground" />
      {/if}
    </span>
    {#if loading}
      <div class="flex min-w-0 flex-1 flex-col gap-1.5 py-0.5">
        <Skeleton class="h-4 w-36 max-w-full" />
        <Skeleton class="h-3.5 w-56 max-w-full" />
      </div>
    {:else}
      <div class="flex min-w-0 flex-col gap-0.5">
        <p class="text-sm font-medium leading-5">{access.title}</p>
        <p id={`${uid}-access`} class="text-[13px] leading-snug text-muted-foreground">
          {access.hint}
        </p>
      </div>
    {/if}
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
    {copy.create}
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
    {copy.stop}
  </Button>
{/snippet}

{#snippet retryButton(className: string, retry: () => void)}
  <Button
    variant="outline"
    class={cn("gap-2", className)}
    aria-describedby={`${uid}-access`}
    onclick={() => handOff(retry)}
    {@attach takeFocusAfterHandOff}
  >
    <RotateCcw class="size-4" />
    {m.common_actions_try_again()}
  </Button>
{/snippet}

{#snippet action(className: string)}
  {#if failure && !loading}
    {@render retryButton(className, failure.onRetry)}
  {:else if showStop}
    {@render stopButton(className)}
  {:else if showCreate}
    {@render createButton(className)}
  {/if}
{/snippet}

{#snippet linkField(url: string, phone: boolean)}
  <div class="flex items-center gap-2">
    <Input
      bind:ref={linkInput}
      value={url}
      readonly
      aria-label={copy.linkLabel}
      class={cn(
        "min-w-0 flex-1 font-mono",
        phone ? "h-10 text-base" : "h-9 text-[13px]",
        pending === "update" && "opacity-50",
      )}
      onfocus={(event) => event.currentTarget.select()}
    />
    <LabeledCopyButton
      label={m.common_actions_copy()}
      tooltip={m.common_actions_copy_link()}
      errorToast={m.common_feedback_couldnt_copy_link()}
      class={phone ? "h-10" : "h-9 px-3"}
      disabled={pending === "stop" || pending === "update"}
      copy={() => onCopy(url)}
      {@attach pending === "update" ? expectHandOff : takeFocusAfterHandOff}
    />
  </div>
{/snippet}

{#snippet statusLine()}
  <p class="sr-only" role="status">
    {#if pending === "create"}
      {copy.creating}
    {:else if pending === "stop"}
      {copy.stopping}
    {:else if pending === "update"}
      {copy.updating}
    {/if}
  </p>
{/snippet}

<Tooltip.Provider>
  {#if isPhone.current}
    <Drawer.Root bind:open fixed repositionInputs={false}>
      <Drawer.Content class="max-h-[85dvh] overflow-hidden">
        <Drawer.Header class="text-left">
          <Drawer.Title>{copy.title}</Drawer.Title>
          <Drawer.Description class="sr-only">{copy.description}</Drawer.Description>
        </Drawer.Header>

        <div
          class="flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        >
          {@render accessRow()}
          {#if link && !failure}
            {@render linkField(link, true)}
          {/if}
          {@render children?.()}
          {@render action("mt-1 h-10 w-full")}
          {@render statusLine()}
        </div>
      </Drawer.Content>
    </Drawer.Root>
  {:else}
    <Dialog.Root bind:open>
      <Dialog.Content onOpenAutoFocus={focusLink}>
        <Dialog.Header class="pb-1">
          <Dialog.Title>{copy.title}</Dialog.Title>
          <Dialog.Description class="sr-only">{copy.description}</Dialog.Description>
        </Dialog.Header>

        <div class="flex min-w-0 flex-col gap-4">
          <div class="flex items-center gap-4">
            {@render accessRow()}
            {@render action("h-9 px-3")}
          </div>
          {#if link && !failure}
            {@render linkField(link, false)}
          {/if}
          {@render children?.()}
          {@render statusLine()}
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}
</Tooltip.Provider>
