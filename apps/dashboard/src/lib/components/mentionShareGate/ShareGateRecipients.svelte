<script lang="ts">
  import type { ShareGateRecipient } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { HoverCard } from "@reintersect/ui";
  import AvatarStack from "$lib/components/agents/rows/AvatarStack.svelte";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";

  interface Props {
    label: string;
    recipients: ReadonlyArray<ShareGateRecipient>;
  }

  const { label, recipients }: Props = $props();

  let open = $state(false);
  let list = $state<HTMLUListElement | null>(null);
  const first = $derived(recipients[0]);
  const countLabel = $derived(
    first?.kind === "circle"
      ? m.sidebar_chrome_share_gate_circle_count({ count: recipients.length })
      : m.sidebar_chrome_share_gate_people_count({ count: recipients.length }),
  );
</script>

{#snippet recipientIdentity(recipient: ShareGateRecipient)}
  {#if recipient.kind === "member"}
    <RowAvatar
      sizes="20px"
      memberId={recipient.id}
      user={recipient.user}
      class="size-5 shrink-0 rounded-full"
    />
  {:else}
    <span class="grid size-5 shrink-0 place-items-center text-sm leading-none" aria-hidden="true">
      {recipient.emoji ?? "#"}
    </span>
  {/if}
  <span class="min-w-0 break-words [overflow-wrap:anywhere]">{recipient.name}</span>
{/snippet}

{#if first}
  <div class="grid min-w-0 grid-cols-2 items-center gap-x-3 gap-y-1 text-xs leading-relaxed">
    <span class="text-muted-foreground">{label}</span>
    {#if recipients.length === 1}
      <span class="inline-flex min-w-0 max-w-full items-center gap-1.5 text-foreground">
        {@render recipientIdentity(first)}
      </span>
    {:else}
      <HoverCard.Root bind:open openDelay={200} closeDelay={120}>
        <HoverCard.Trigger>
          {#snippet child({ props })}
            <button
              {...props}
              type="button"
              onclick={() => (open = !open)}
              onkeydown={(event) => {
                if (!(open && list)) return;

                const scrollTargets: Record<string, number> = {
                  ArrowDown: list.scrollTop + 32,
                  ArrowUp: list.scrollTop - 32,
                  PageDown: list.scrollTop + list.clientHeight,
                  PageUp: list.scrollTop - list.clientHeight,
                  Home: 0,
                  End: list.scrollHeight,
                };
                const top = scrollTargets[event.key];
                if (top === undefined) return;

                event.preventDefault();
                list.scrollTop = top;
              }}
              aria-label={m.sidebar_chrome_share_gate_show_recipients({ label, count: recipients.length })}
              class="-my-1 -ml-1.5 inline-flex min-h-8 max-w-full items-center justify-self-start gap-2 rounded-md px-1.5 text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span aria-hidden="true">
                <AvatarStack
                  entries={recipients.slice(0, 3)}
                  sharedWithCount={recipients.length}
                  class="-space-x-1 [&>*]:size-6 [&>*]:ring-0 [&>span]:text-sm"
                />
              </span>
              <span class="whitespace-nowrap tabular-nums">{countLabel}</span>
            </button>
          {/snippet}
        </HoverCard.Trigger>
        <HoverCard.Content
          align="start"
          sideOffset={4}
          class="mt-0 w-64 max-w-[calc(100vw-2rem)] rounded-xl p-3"
          role="dialog"
          aria-label={label}
        >
          <p class="mb-2 text-xs font-medium text-muted-foreground">{label}</p>
          <ul
            bind:this={list}
            class="flex max-h-60 flex-col gap-2 overflow-y-auto overscroll-contain"
          >
            {#each recipients as recipient (recipient.kind + recipient.id)}
              <li class="flex min-w-0 items-center gap-2 text-sm">
                {@render recipientIdentity(recipient)}
              </li>
            {/each}
          </ul>
        </HoverCard.Content>
      </HoverCard.Root>
    {/if}
  </div>
{/if}
