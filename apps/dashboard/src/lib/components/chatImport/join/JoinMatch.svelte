<script lang="ts">
  import type { Snippet } from "svelte";
  import type { DiscordJoinCircle, DiscordJoinInfo, DiscordJoinWaiting } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Button, FacehashAvatar } from "@reintersect/ui";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { Option } from "effect";
  import CircleChips from "./CircleChips.svelte";

  interface JoinMatchAction {
    readonly label: string;
    readonly busyLabel: string;
  }

  interface Props {
    invite: DiscordJoinInfo;
    person: DiscordJoinWaiting["person"];
    headline: string;
    description?: string;
    circles: ReadonlyArray<DiscordJoinCircle>;
    action: Option.Option<JoinMatchAction>;
    busy: boolean;
    failureLine: Option.Option<string>;
    onAction: () => void;
    children?: Snippet;
  }

  const {
    invite,
    person,
    headline,
    description,
    circles,
    action,
    busy,
    failureLine,
    onAction,
    children,
  }: Props = $props();

  const currentAction = $derived(Option.getOrNull(action));
  const currentFailure = $derived(Option.getOrNull(failureLine));
</script>

<div class="flex flex-col items-center gap-6 text-center">
  <div
    class="relative animate-in fade-in-0 zoom-in-95 duration-500 ease-out motion-reduce:animate-none"
  >
    <FacehashAvatar
      id={person.displayName}
      name={person.displayName}
      imageUrl={Option.getOrNull(person.avatarUrl)}
      class="size-16 rounded-full"
    />
    <OrgAvatarWrapper
      src={Option.getOrNull(invite.workspace.logoUrl)}
      name={invite.workspace.name}
      orgId={invite.workspace.name}
      class="absolute -bottom-1 -right-1 size-6 rounded-md ring-2 ring-background dark:ring-background"
      fallbackClass="text-[10px]"
    />
  </div>

  <div
    class="flex flex-col gap-1.5 animate-in fade-in-0 slide-in-from-bottom-1 fill-mode-both delay-75 duration-500 ease-out motion-reduce:animate-none"
  >
    <p class="text-sm text-muted-foreground">{person.displayName}</p>
    <h1 class="text-balance text-xl font-semibold tracking-tight tabular-nums">{headline}</h1>
    {#if description}
      <p class="text-pretty text-sm text-muted-foreground">{description}</p>
    {/if}
  </div>

  {#if circles.length > 0}
    <CircleChips {circles} />
  {/if}

  <div class="flex w-full flex-col gap-3">
    {#if currentFailure}
      <p role="alert" class="text-pretty text-sm text-destructive">{currentFailure}</p>
    {/if}
    {#if currentAction}
      <Button
        class="w-full bg-brand-700 text-white transition-colors hover:bg-brand-600 disabled:bg-brand-600/60 disabled:text-white/80 disabled:opacity-100"
        disabled={busy}
        onclick={onAction}
      >
        {#if busy}
          <LoaderCircle class="animate-spin" aria-hidden="true" />
          {currentAction.busyLabel}
        {:else}
          {currentAction.label}
        {/if}
      </Button>
    {/if}
    {@render children?.()}
  </div>
</div>
