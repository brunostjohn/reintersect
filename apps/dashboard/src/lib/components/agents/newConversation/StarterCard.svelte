<script lang="ts">
  import type { DealtStarter } from "./engine";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";
  import { STARTER_CATEGORY_STYLES } from "./starterCategoryStyle";

  interface Props {
    starter: DealtStarter;
    onPick: (starter: DealtStarter) => void;
    onDismiss: (starter: DealtStarter) => void;
  }

  const { starter, onPick, onDismiss }: Props = $props();

  const style = $derived(STARTER_CATEGORY_STYLES[starter.category]);
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    {#snippet child({ props })}
      <div {...props} class="group/card relative flex min-w-0">
        <button
          type="button"
          class={cn(
            "flex min-w-0 flex-1 gap-3 rounded-xl border border-border/70 bg-background p-4 text-left transition-colors",
            "flex-row items-start sm:flex-col sm:gap-4",
            "[@media(hover:hover){&:hover}]:border-border [@media(hover:hover){&:hover}]:bg-muted/30",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          )}
          onclick={() => onPick(starter)}
          {...testIdProps("agentStarterCard")}
        >
          <span
            class={cn("grid size-8 shrink-0 place-items-center rounded-full", style.discClass)}
            aria-hidden="true"
          >
            <style.Icon class="size-4" />
          </span>

          <span class="flex min-w-0 flex-1 flex-col gap-1">
            <span class="text-sm font-medium leading-5">{starter.title}</span>
            <span
              class="line-clamp-3 text-[13px] leading-[1.45] text-muted-foreground [text-wrap:pretty]"
              {...testIdProps("agentStarterPrompt")}
            >
              {starter.text}
            </span>
          </span>
        </button>

        <button
          type="button"
          aria-label={m.agents_starter_dismiss()}
          class="absolute right-4 top-5 grid size-6 place-items-center rounded-full text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-focus-within/card:opacity-100 [@media(hover:hover)]:group-hover/card:opacity-100 [@media(hover:none)]:opacity-100"
          onclick={(event) => {
            event.stopPropagation();
            onDismiss(starter);
          }}
        >
          <X class="size-3.5" />
        </button>
      </div>
    {/snippet}
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content>
    <DropdownContextMenu.Item onSelect={() => onDismiss(starter)}>
      <EyeOff class="mr-2 size-4" />
      <span>{m.agents_starter_dismiss()}</span>
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
