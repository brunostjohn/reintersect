<script lang="ts">
  import type { CircleStatusIcon } from "@reintersect/effect/schema";
  import type { CircleStatusSource } from "./statusSet";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { CONVERSATION_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
  import { Option } from "effect";
  import StatusIconPicker from "./StatusIconPicker.svelte";
  import { committedLabel } from "./statusSet";

  interface Props {
    status: CircleStatusSource;
    canRemove: boolean;
    onrename: (label: string) => void;
    onicon: (icon: CircleStatusIcon | null) => void;
    onremove: () => void;
  }

  const { status, canRemove, onrename, onicon, onremove }: Props = $props();

  let draft = $state<string | null>(null);

  const commit = () => {
    if (draft === null) return;

    const next = committedLabel({ draft, current: status.label });

    draft = null;

    if (Option.isSome(next)) onrename(next.value);
  };

  const handleKeydown = (event: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      draft = null;
      event.currentTarget.blur();
    }
  };
</script>

<div class="flex h-9 items-center gap-2" data-circle-status={status.id}>
  <StatusIconPicker
    phase={status.phase}
    icon={status.icon}
    label={status.label}
    onselect={onicon}
  />
  <input
    type="text"
    value={draft ?? status.label}
    maxlength={CONVERSATION_TITLE_MAX_LENGTH}
    title={status.label}
    aria-label={m.circle_chat_settings_status_name()}
    enterkeyhint="done"
    spellcheck="false"
    class="h-8 min-w-0 flex-1 text-ellipsis rounded-md border border-transparent bg-transparent px-2 text-sm text-foreground outline-none transition-colors hover:bg-muted/50 focus-visible:border-input focus-visible:bg-background focus-visible:ring-2 focus-visible:ring-ring"
    oninput={(event) => (draft = event.currentTarget.value)}
    onblur={commit}
    onkeydown={handleKeydown}
  >
  {#if canRemove}
    <Button
      variant="ghost"
      size="icon"
      class="size-8 shrink-0 text-muted-foreground hover:text-foreground"
      aria-label={m.circle_chat_settings_status_remove({ label: status.label })}
      onclick={onremove}
    >
      <Trash2 class="size-3.5" />
    </Button>
  {/if}
</div>
