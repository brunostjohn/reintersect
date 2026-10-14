<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, cn, Popover } from "@reintersect/ui";
  import { type Emoji, EmojiPicker } from "@reintersect/ui/emojiPicker";
  import { mutators } from "@reintersect/zero";
  import { Array, Option, pipe } from "effect";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    circleId: string;
    emoji: string;
  }

  const { circleId, emoji }: Props = $props();

  let open = $state(false);
  let failed = $state(false);

  const updateEmoji = useZeroMutation(() => ({
    mutator: mutators.team.updateEmoji,
    errorMessage: m.settings_circle_general_emoji_failed(),
    onMutate: () => {
      failed = false;
    },
    onError: () => {
      failed = true;
    },
    onServerFailure: () => {
      failed = true;
    },
  }));

  const pick = (picked: Emoji) => {
    open = false;

    const next = pipe(
      Array.head(picked.skins),
      Option.map(({ native }) => native),
      Option.filter((native) => native !== emoji),
    );

    if (Option.isNone(next)) return;

    void updateEmoji.mutate({ id: circleId, emoji: next.value });
  };
</script>

<div class="flex items-center gap-4 px-4 py-4 @sm:px-5">
  <button
    type="button"
    class="flex size-12 shrink-0 items-center justify-center rounded-md text-[32px] leading-none outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    aria-label={m.settings_circle_general_emoji_change_label()}
    onclick={() => (open = true)}
  >
    {emoji}
  </button>

  <div class="min-w-0 flex-1">
    <p class="text-sm font-medium">{m.settings_circle_general_emoji_title()}</p>
    <p class="mt-px text-pretty text-[13px] text-muted-foreground">
      {m.settings_circle_general_emoji_hint()}
    </p>
    {#if failed}
      <p role="alert" class="mt-px text-[13px] text-destructive">
        {m.settings_circle_general_emoji_failed()}
      </p>
    {/if}
  </div>

  <Popover.Root bind:open>
    <Popover.Trigger
      class={cn(
        buttonVariants({ variant: "secondary", size: "sm" }),
        "h-8 shrink-0 px-3 text-[13px]",
      )}
    >
      {m.settings_circle_general_emoji_change()}
    </Popover.Trigger>
    <Popover.Content
      class="w-fit p-0"
      align="end"
      onOpenAutoFocus={(event) => event.preventDefault()}
    >
      <EmojiPicker onSelect={pick} />
    </Popover.Content>
  </Popover.Root>
</div>
