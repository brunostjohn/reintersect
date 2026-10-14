<script lang="ts">
  import type { ChatNotificationMode } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import { ChatNotificationModeSchema } from "@reintersect/effect/schema";
  import { RadioGroup } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { Schema } from "effect";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    teamId: string;
    mode: ChatNotificationMode;
  }

  const { teamId, mode }: Props = $props();

  const setMode = useZeroMutation(() => ({
    mutator: mutators.circleChat.setNotificationMode,
    errorMessage: m.circle_chat_settings_notifications_failed(),
  }));

  const choose = (value: string) => {
    if (!Schema.is(ChatNotificationModeSchema)(value) || value === mode) return;

    void setMode.mutate({ teamId, mode: value });
  };
</script>

<section aria-labelledby="circle-chat-notification-mode">
  <h2 id="circle-chat-notification-mode" class="mb-2 text-sm font-medium text-muted-foreground">
    {m.circle_chat_settings_notifications_heading()}
  </h2>
  <RadioGroup.Root
    bind:value={() => mode, choose}
    aria-labelledby="circle-chat-notification-mode"
    class="gap-0 overflow-hidden rounded-xl border border-muted-foreground/20"
  >
    {#each ChatNotificationModeSchema.literals as option, index (option)}
      {#if index > 0}
        <div class="border-t border-border/70"></div>
      {/if}
      <label
        for={`circle-chat-notification-mode-${option}`}
        class="flex cursor-pointer items-center gap-4 px-4 py-4 transition-colors active:bg-muted [@media(hover:hover)]:hover:bg-accent/40 sm:px-5"
      >
        <span class="min-w-0 flex-1 select-none">
          <span class="block text-sm font-medium">
            {m.circle_chat_settings_notifications_title({ mode: option })}
          </span>
          <span class="mt-px block text-[13px] text-muted-foreground">
            {m.circle_chat_settings_notifications_description({ mode: option })}
          </span>
        </span>
        <RadioGroup.Item
          id={`circle-chat-notification-mode-${option}`}
          value={option}
          class="shrink-0"
        />
      </label>
    {/each}
  </RadioGroup.Root>
  <p class="mt-2.5 text-[13px] text-muted-foreground">
    {m.circle_chat_settings_notifications_always()}
  </p>
</section>
