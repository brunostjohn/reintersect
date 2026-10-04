<script module lang="ts">
  export const INTERNAL_REPLY_HOTKEY = "Mod+Shift+L";
</script>

<script lang="ts">
  import type { ConnectPeerIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import type { ConnectComposerLock } from "./types";
  import Lock from "@lucide/svelte/icons/lock";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, IsPhone, mergeProps, Tooltip } from "@reintersect/ui";
  import Shortcut from "$lib/components/Shortcut.svelte";
  import { useAgentNoun } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";

  interface Props {
    internal?: boolean;
    lock?: ConnectComposerLock;
    agentAnswered?: boolean;
    counterpart?: ConnectPeerIdentity;
    class?: string;
  }

  let {
    internal = $bindable(false),
    lock,
    agentAnswered = false,
    counterpart,
    class: className,
  }: Props = $props();

  const isPhone = new IsPhone();
  const agentNoun = useAgentNoun();

  const locked = $derived(lock !== undefined);
  const pressed = $derived(internal || locked);
  const tooltip = $derived.by(() => {
    if (lock === "agent") return m.connect_composer_agent_locked();
    if (lock === "internal") return m.connect_composer_internal_locked();
    if (lock === "mention") return m.connect_composer_mention_locked();
    if (internal && agentAnswered) {
      return m.connect_composer_agent_thread_internal({ noun: agentNoun.lower });
    }
    if (internal) return m.connect_composer_internal_description();
    if (counterpart && agentAnswered) {
      return m.connect_composer_agent_thread_shared({
        workspace: counterpart.displayName,
        noun: agentNoun.lower,
      });
    }
    if (counterpart) return m.connect_composer_notice({ workspace: counterpart.displayName });

    return m.connect_composer_internal_toggle();
  });

  const preserveEditorFocus = (event: MouseEvent) => {
    event.preventDefault();
  };

  const toggle = () => {
    if (!locked) internal = !internal;
  };
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button
        {...mergeProps(props, {
          onclick: toggle,
          onpointerdown: preserveEditorFocus,
          onmousedown: preserveEditorFocus,
        })}
        {...testIdProps("internalReplyToggle")}
        variant="ghost"
        size="icon"
        aria-pressed={pressed}
        aria-disabled={locked}
        aria-keyshortcuts="Meta+Shift+L Control+Shift+L"
        aria-label={m.connect_composer_internal_toggle()}
        class={cn(
          "composer-action composer-choice relative h-6 w-auto gap-0 rounded-full p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          pressed
            ? "bg-muted text-foreground hover:bg-muted/70"
            : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
          locked && "cursor-default opacity-70 hover:bg-muted",
          className,
        )}
      >
        <span
          class="faces grid h-full place-items-center"
          data-face={pressed ? "internal" : "audience"}
        >
          {#if counterpart}
            <span class="face audience-face" aria-hidden="true">
              <ConnectPeerLogo
                id={counterpart.id}
                organizationId={counterpart.organizationId}
                name={counterpart.displayName}
                avatarUrl={counterpart.avatarUrl}
                class="size-[18px] rounded-[4px] @md:size-[14px] @md:rounded-[3px] [&_*]:rounded-[inherit]"
                fallbackClass="text-[7px] @md:text-[6px]"
              />
            </span>
          {/if}
          <span class="face lock-face" class:lock-only={!counterpart}><Lock /></span>
        </span>
        <span class="composer-choice-label min-w-0 overflow-hidden" aria-hidden="true">
          <span class="block whitespace-nowrap pr-2 text-xs font-normal text-muted-foreground">
            {m.connect_composer_internal_toggle()}
          </span>
        </span>
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Portal>
    <Tooltip.Content class="flex max-w-xs items-center gap-2 text-pretty" collisionPadding={8}>
      <p>{tooltip}</p>
      {#if !(locked || isPhone.current)}
        <Shortcut meta shift keys="L" />
      {/if}
    </Tooltip.Content>
  </Tooltip.Portal>
</Tooltip.Root>

<style>
  .face {
    grid-area: 1 / 1;
    display: grid;
    place-items: center;
    transition:
      opacity 120ms ease-out,
      scale 180ms cubic-bezier(0.23, 1, 0.32, 1);
  }

  .faces[data-face="audience"] .lock-face:not(.lock-only),
  .faces[data-face="internal"] .audience-face {
    opacity: 0;
    scale: 0.75;
  }

  @media (prefers-reduced-motion: reduce) {
    .face {
      transition: opacity 120ms ease-out;
    }

    .faces[data-face="audience"] .lock-face:not(.lock-only),
    .faces[data-face="internal"] .audience-face {
      scale: 1;
    }
  }
</style>
