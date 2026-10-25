<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, Input, Label, ResponsiveDialog } from "@reintersect/ui";
  import { CALL_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
  import { untrack } from "svelte";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";

  interface Props {
    open: boolean;
    currentTitle: string | null;
    conversationTitle?: string;
    onSave: (title: string) => void;
  }

  let { open = $bindable(), currentTitle, conversationTitle, onSave }: Props = $props();

  const callNoun = useCallNoun();
  const fieldLabel = $derived(m.calls_recap_rename_field_label({ noun: callNoun() }));

  const id = $props.id();

  let title = $state(untrack(() => currentTitle ?? ""));

  const unchanged = $derived(title.trim() === (currentTitle ?? "").trim());

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    if (unchanged) {
      open = false;
      return;
    }

    onSave(title.trim());
    open = false;
  };
</script>

<ResponsiveDialog.Root bind:open drawerRepositionInputs={false}>
  <ResponsiveDialog.Content class="gap-0 p-0 sm:max-w-md sm:rounded-xl">
    <form class="flex flex-col" onsubmit={submit}>
      <ResponsiveDialog.Header class="space-y-1.5 p-5 pb-4 text-left" dialogClass="pr-12">
        <ResponsiveDialog.Title class="text-base">
          {m.calls_recap_rename_title({ noun: callNoun() })}
        </ResponsiveDialog.Title>
        <ResponsiveDialog.Description class="text-sm">
          {m.calls_recap_rename_description({ noun: callNoun() })}
        </ResponsiveDialog.Description>
      </ResponsiveDialog.Header>

      <div class="flex flex-col gap-1.5 px-5">
        <Label for="{id}-title" class="sr-only">{fieldLabel}</Label>
        <Input
          id="{id}-title"
          bind:value={title}
          maxlength={CALL_TITLE_MAX_LENGTH}
          placeholder={conversationTitle ?? fieldLabel}
          autocomplete="off"
        />
        <p class="text-xs text-muted-foreground">{m.calls_recap_rename_hint()}</p>
      </div>

      <ResponsiveDialog.Footer
        class="items-center gap-2 p-5 pt-4"
        drawerClass="items-start pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        <Button
          type="submit"
          class="min-h-11 bg-brand-600 text-white hover:bg-brand-700 sm:min-h-10"
        >
          {m.common_actions_save()}
        </Button>
      </ResponsiveDialog.Footer>
    </form>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
