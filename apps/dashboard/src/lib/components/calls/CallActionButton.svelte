<script lang="ts">
  import type { CallIntentState } from "./callIntent.svelte";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Dropdown, mergeProps, Tooltip } from "@reintersect/ui";
  import HoldToSkipHint from "$lib/components/teams/postView/HoldToSkipHint.svelte";
  import { createNonPropagatingHandler, testIdProps } from "$lib/utils";
  import CallActionMenu from "./CallActionMenu.svelte";

  interface Props {
    intent: CallIntentState;
    variant?: "default" | "floating";
  }

  const { intent, variant = "default" }: Props = $props();

  const triggerId = $props.id();

  let menuOpen = $state(false);

  const skipMenuOnAlt = (event: PointerEvent) => {
    if (event.altKey) event.preventDefault();
  };

  const joinOnAlt = createNonPropagatingHandler((event: MouseEvent) => {
    if (!event.altKey) return;

    menuOpen = false;
    void intent.request({ skipPreview: true });
  });
</script>

{#if intent.enabled}
  <Dropdown.Root bind:open={menuOpen}>
    <Dropdown.Trigger id={triggerId}>
      {#snippet child({ props: dropdownProps })}
        <Tooltip.Root delayDuration={700}>
          <Tooltip.Trigger id={triggerId}>
            {#snippet child({ props: tooltipProps })}
              <Button
                {...mergeProps(
                { onpointerdown: skipMenuOnAlt, onclick: joinOnAlt },
                tooltipProps,
                dropdownProps,
              )}
                variant="ghost"
                aria-label={intent.label}
                disabled={intent.pending}
                class={cn(
                "aspect-square rounded-full p-0 transition-colors hover:text-primary",
                variant === "floating" ? "size-11" : "size-10 md:size-auto md:p-2",
                menuOpen ? "text-primary" : "text-muted-foreground",
              )}
                {...testIdProps("callAction")}
              >
                <span class="relative inline-flex">
                  <Phone class={variant === "floating" ? "!size-5" : "!size-5 md:!size-4"} />
                  {#if intent.live}
                    <span
                      class="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-brand-600 dark:bg-brand-300"
                      aria-hidden="true"
                    ></span>
                  {/if}
                </span>
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content class="bg-opacity-10 backdrop-blur-md backdrop-saturate-150">
            <p>{intent.pending ? m.calls_joining() : intent.label}</p>
            {#if !intent.pending}
              <HoldToSkipHint suffix={m.calls_hold_to_skip_join_suffix()} />
            {/if}
          </Tooltip.Content>
        </Tooltip.Root>
      {/snippet}
    </Dropdown.Trigger>

    {#if menuOpen}
      <CallActionMenu {intent} align={variant === "floating" ? "end" : "start"} />
    {/if}
  </Dropdown.Root>
{/if}
