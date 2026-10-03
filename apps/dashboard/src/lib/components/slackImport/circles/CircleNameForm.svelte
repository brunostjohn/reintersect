<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { m } from "@reintersect/copy/messages";
  import { Button, Input } from "@reintersect/ui";
  import { CIRCLE_NAME_MAX_LENGTH } from "./circleDraftGroup";
  import { BAR_BUTTON_CLASS } from "./rowStyles";

  interface Props {
    onCreate: (name: string) => void;
    onCancel: () => void;
  }

  const { onCreate, onCancel }: Props = $props();

  let name = $state("");

  const focusOnOpen: Attachment<HTMLInputElement> = (input) => {
    input.focus();
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    onCreate(name);
  };

  const cancelOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;

    event.preventDefault();
    event.stopPropagation();
    onCancel();
  };
</script>

<form class="flex min-w-0 flex-1 flex-wrap items-center gap-2" onsubmit={submit}>
  <Input
    bind:value={name}
    maxlength={CIRCLE_NAME_MAX_LENGTH}
    placeholder={m.slack_import_bulk_new_circle_placeholder()}
    aria-label={m.slack_import_bulk_new_circle_placeholder()}
    class="h-8 min-w-40 flex-1 bg-background px-2.5 text-[13px] md:text-[13px]"
    onkeydown={cancelOnEscape}
    {@attach focusOnOpen}
  />
  <Button type="submit" size="sm" class={BAR_BUTTON_CLASS}>
    {m.slack_import_bulk_new_circle_confirm()}
  </Button>
  <Button variant="ghost" size="sm" class={BAR_BUTTON_CLASS} onclick={onCancel}>
    {m.common_actions_cancel()}
  </Button>
</form>
