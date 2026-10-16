<script lang="ts">
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { Button, ResponsiveDialog, useIsPhone } from "@reintersect/ui";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { useStartPostDecision } from "$lib/hooks";

  interface Props {
    open: boolean;
    postId: string;
    teamId: string;
    isUpdate: boolean;
  }

  let { open = $bindable(), postId, teamId, isUpdate }: Props = $props();

  const startDecision = useStartPostDecision();
  const isPhone = useIsPhone();
  const circleWritable = useCircleWritable();

  let submitting = $state(false);

  const tiptap = createTiptap({
    type: "resolutionNote",
    placeholder: m.circles_update_decision_note_placeholder(),
    autofocus: true,
    onSend: () => void handleResolve(),
  });

  const handleResolve = async () => {
    if (submitting || !circleWritable.current) return;

    submitting = true;
    const resolutionNote = getDocStatus(tiptap.editor.state.doc).ready
      ? trimJsonContent(tiptap.getJSON())
      : undefined;
    const started = await startDecision({
      postId,
      teamId,
      source: "resolve_dialog",
      isUpdate,
      mode: "resolve",
      resolutionNote,
    });
    submitting = false;

    if (started) {
      tiptap.clear();
      open = false;
    }
  };
</script>

<ResponsiveDialog.Root
  bind:open={() => open && circleWritable.current, (next) => (open = next)}
  drawerRepositionInputs={false}
>
  <ResponsiveDialog.Content
    dialogHideClose
    dialogOnOpenAutoFocus={(event) => {
      event.preventDefault();
      tiptap.editor.commands.focus();
    }}
    class="flex max-h-[90dvh] flex-col gap-0 overflow-clip p-0 sm:max-w-[40rem] sm:rounded-xl"
    drawerClass="max-h-[92dvh]"
  >
    <ResponsiveDialog.Header class="shrink-0 space-y-1.5 p-5 pb-4 text-left" dialogClass="pr-12">
      <ResponsiveDialog.Title class="text-base">{m.circles_resolve_title()}</ResponsiveDialog.Title>
      <ResponsiveDialog.Description class="text-sm">
        {m.circles_resolve_description()}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    {#if !isPhone.current}
      <Button
        variant="ghost"
        class="absolute right-3 top-3 size-8 rounded-full p-0 text-muted-foreground hover:text-foreground"
        aria-label={m.common_actions_close()}
        disabled={submitting}
        onclick={() => (open = false)}
      >
        <X class="size-4" />
      </Button>
    {/if}
    <div class="flex min-h-0 min-w-0 flex-col px-5">
      <div class="min-h-0 space-y-1.5 overflow-x-hidden overflow-y-auto overscroll-none">
        <Tiptap
          controller={tiptap}
          aria-label={m.circles_update_decision_note_placeholder()}
          class="max-h-[min(30dvh,16rem)] w-full min-w-0 overflow-y-auto overscroll-none rounded-lg border border-input px-3 py-2"
          fuckYourPadding
        />
        <p class="text-xs text-muted-foreground">
          {m.circles_resolve_note_hint()}
        </p>
      </div>
    </div>
    <ResponsiveDialog.Footer
      class="shrink-0 gap-2 p-5 pt-4"
      drawerClass="pb-[max(1.25rem,env(safe-area-inset-bottom))]"
    >
      {#if !isPhone.current}
        <Button variant="ghost" onclick={() => (open = false)} disabled={submitting}
          >{m.common_actions_cancel()}</Button
        >
      {/if}
      <Button
        class="min-h-11 bg-brand-600 text-white hover:bg-brand-700"
        onclick={handleResolve}
        disabled={submitting}
        data-testid="resolveConversationSubmit"
      >
        {m.circles_resolve_action()}
      </Button>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
