<script lang="ts">
  import type { OwnVoiceLoader } from "./ownVoice";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, Button, buttonVariants, cn, Skeleton } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { createQuery } from "@tanstack/svelte-query";
  import { useZero, useZeroMutation } from "$lib/components/zero";
  import { loadOwnVoice, ownVoiceQueryOptions } from "./ownVoice";

  interface Props {
    loadVoice?: OwnVoiceLoader;
    class?: string;
  }

  const { loadVoice = loadOwnVoice, class: className }: Props = $props();

  const z = useZero();

  let dialogOpen = $state(false);
  let done = $state(false);

  const voice = createQuery(() => ownVoiceQueryOptions(z.context?.memberId, loadVoice));
  const samples = $derived(voice.data?.samples);
  const status = $derived.by(() => {
    if (samples === undefined) {
      return voice.isError ? m.settings_user_preferences_voice_status_failed() : null;
    }

    return samples > 0
      ? m.settings_user_preferences_voice_status_learned({ count: samples })
      : m.settings_user_preferences_voice_status_none();
  });

  const reset = useZeroMutation(() => ({
    mutator: mutators.voice.resetOwnVoice,
    errorMessage: m.settings_user_preferences_voice_reset_failed(),
    onError: () => {
      done = false;
    },
  }));

  const confirm = () => {
    dialogOpen = false;
    done = true;
    void reset.mutate({});
  };
</script>

<section class={className} aria-labelledby="voice-heading" data-voice-recognition-setting="">
  <h2 id="voice-heading" class="mb-3 text-[15px] font-medium">
    {m.settings_user_preferences_voice()}
  </h2>
  <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
    <div class="flex items-center gap-4 px-4 py-4 sm:px-5">
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium">{m.settings_user_preferences_voice_label()}</p>
        <p class="mt-px grid text-pretty text-[13px] text-muted-foreground" aria-live="polite">
          <span
            class={cn(
              "col-start-1 row-start-1 transition-opacity duration-150 ease-out motion-reduce:transition-none",
              done && "opacity-0",
            )}
            aria-hidden={done}
          >
            {m.settings_user_preferences_voice_description()}
          </span>
          <span
            class={cn(
              "col-start-1 row-start-1 transition-opacity duration-150 ease-out motion-reduce:transition-none",
              !done && "opacity-0",
            )}
            aria-hidden={!done}
            data-voice-reset-done={done ? "" : undefined}
          >
            {m.settings_user_preferences_voice_reset_done()}
          </span>
        </p>
        <p
          class="mt-0.5 grid h-5 items-center text-[13px] leading-5 text-muted-foreground"
          data-voice-status=""
        >
          <span
            class={cn(
              "col-start-1 row-start-1 min-w-0 truncate transition-opacity duration-150 ease-out motion-reduce:transition-none",
              done && "opacity-0",
            )}
            aria-hidden={done}
          >
            {#if status === null}
              <Skeleton
                tag="span"
                class="inline-block h-3 w-36 max-w-full align-middle"
                aria-hidden="true"
              />
              <span class="sr-only">{m.settings_user_preferences_voice_status_checking()}</span>
            {:else}
              {status}
            {/if}
          </span>
          <span
            class={cn(
              "col-start-1 row-start-1 min-w-0 truncate transition-opacity duration-150 ease-out motion-reduce:transition-none",
              !done && "opacity-0",
            )}
            aria-hidden={!done}
          >
            {m.settings_user_preferences_voice_status_none()}
          </span>
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        class="shrink-0 text-[13px]"
        onclick={() => (dialogOpen = true)}
      >
        {m.settings_user_preferences_voice_reset()}
      </Button>
    </div>
  </div>
</section>

<AlertDialog.Root bind:open={dialogOpen}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.settings_user_preferences_voice_reset_title()}</AlertDialog.Title>
      <AlertDialog.Description>
        {m.settings_user_preferences_voice_reset_body()}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>{m.common_actions_cancel()}</AlertDialog.Cancel>
      <AlertDialog.Action class={buttonVariants({ variant: "destructive" })} onclick={confirm}>
        {m.settings_user_preferences_voice_reset_confirm()}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
