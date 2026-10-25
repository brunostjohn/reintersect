<script module lang="ts">
  import ClaudeIcon from "@reintersect/ui/components/ClaudeIcon";
  import OpenAIIcon from "@reintersect/ui/components/OpenAIIcon";

  const HARNESSES = {
    claudeCode: { name: "Claude Code", icon: ClaudeIcon },
    codex: { name: "Codex", icon: OpenAIIcon },
  } as const;

  const CONTROL_CLASS =
    "inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full text-sm font-medium";
</script>

<script lang="ts">
  import type { StoryRunSettings } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";

  interface Props {
    settings: StoryRunSettings;
    generating: boolean;
    compact: boolean;
  }

  const { settings, generating, compact }: Props = $props();

  const harness = $derived(HARNESSES[settings.harness]);
  const HarnessIcon = $derived(harness.icon);
</script>

<section
  class={[
    "absolute bottom-0 left-0 right-0 z-10 w-full shrink-0 bg-transparent",
    compact ? "px-3 pb-3" : "px-5 pb-5",
  ]}
>
  <div class="mx-auto max-w-3xl">
    <div
      class="relative z-10 w-full rounded-3xl border border-input border-opacity-75 bg-popover bg-opacity-50 p-0 backdrop-blur-xl backdrop-brightness-50 backdrop-saturate-150"
    >
      <div class="flex flex-col pt-1">
        <div class="min-h-[44px] px-4 pb-2 pt-3 text-base leading-[1.3]">
          <p class="text-muted-foreground">Ask anything</p>
        </div>

        <div class="@container mt-5 flex w-full items-center justify-between gap-2 px-3 pb-3">
          <div class="flex shrink-0 items-center gap-1">
            <span
              class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-card-foreground/15 text-muted-foreground"
            >
              <Icon id="plus" size={16} class="size-4" />
            </span>
          </div>

          <div class="ml-auto flex min-w-0 items-center gap-1 @xl:gap-2">
            {#if compact}
              <span class={[CONTROL_CLASS, "min-w-0 gap-1.5 px-3 text-foreground"]}>
                <HarnessIcon class="size-4 shrink-0" aria-hidden="true" />
                <span class="sr-only">{harness.name}</span>
                <span class="min-w-0 truncate">{settings.shortModel}</span>
                <span
                  aria-hidden="true"
                  class="hidden size-1 shrink-0 rounded-full bg-muted-foreground/60 @[20rem]:block"
                ></span>
                <span class="hidden shrink-0 text-muted-foreground @[20rem]:inline"
                  >{settings.effort}</span
                >
                <Icon
                  id="chevron-down"
                  size={14}
                  class="hidden size-3.5 shrink-0 text-muted-foreground @[20rem]:block"
                />
              </span>
            {:else}
              <span class={[CONTROL_CLASS, "gap-2 px-3 text-muted-foreground @xl:px-4"]}>
                <HarnessIcon class="size-4 shrink-0" aria-hidden="true" />
                <span class="sr-only @xl:not-sr-only">{harness.name}</span>
              </span>
              <span class="hidden h-4 w-px shrink-0 bg-border @xl:block"></span>
              <span class={[CONTROL_CLASS, "min-w-0 px-2.5 text-foreground @xl:px-4"]}>
                <span class="truncate">{settings.model}</span>
              </span>
              <span class="hidden h-4 w-px shrink-0 bg-border @xl:block"></span>
              <span class={[CONTROL_CLASS, "px-2.5 text-foreground @xl:px-4"]}
                >{settings.effort}</span
              >
            {/if}

            <span
              class={[
                "inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground",
                !generating && "opacity-50",
              ]}
            >
              {#if generating}
                <Icon id="square" size={16} class="size-4 fill-current" />
              {:else}
                <Icon id="arrow-up" size={18} class="h-[18px] w-[18px]" />
              {/if}
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</section>
