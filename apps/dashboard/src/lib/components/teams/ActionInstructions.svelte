<script lang="ts">
  import type { TiptapController } from "@reintersect/tiptap-svelte";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { getDocStatus, Tiptap } from "@reintersect/tiptap-svelte";
  import { Button } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { slide } from "svelte/transition";

  interface Props {
    controller: TiptapController;
    initiallyOpen?: boolean;
  }

  const { controller, initiallyOpen = false }: Props = $props();

  const hasInitialNote = untrack(() => getDocStatus(controller.editor.state.doc).ready);

  let revealed = $state(false);
  let revealDuration = $state(160);

  const expanded = $derived(initiallyOpen || hasInitialNote || revealed);
</script>

<div class="min-w-0">
  {#if expanded}
    <p class="flex min-h-9 items-center text-sm">{m.circles_action_instructions_label()}</p>
    <div
      class="pt-2"
      in:slide={{ duration: prefersReducedMotion.current ? 0 : revealDuration }}
      onintroend={() => {
        if (revealed) controller.editor.commands.focus();
      }}
    >
      <Tiptap
        {controller}
        class="max-h-[min(30dvh,16rem)] w-full min-w-0 overflow-y-auto overscroll-none rounded-lg border border-input bg-muted/30 px-3 py-2.5 text-sm leading-5 focus-within:ring-2 focus-within:ring-ring [&_.tiptapEditor]:[--tiptap-paragraph-leading:1.25rem]"
        fuckYourPadding
      />
    </div>
  {:else}
    <Button
      variant="ghost"
      class="-ml-2 h-9 gap-1.5 px-2 text-sm font-normal"
      onclick={(event) => {
        revealDuration = event.detail === 0 ? 0 : 160;
        revealed = true;
      }}
    >
      <Plus class="size-3.5 text-muted-foreground" aria-hidden="true" />
      {m.circles_action_instructions_label()}
    </Button>
  {/if}
</div>
