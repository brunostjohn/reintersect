<script lang="ts">
  import { Checkbox, cn } from "@reintersect/ui";
  import { EASE, type MultiChoiceReply } from "./lib";
  import ReplyBody from "./ReplyBody.svelte";

  interface Props {
    choice: MultiChoiceReply;
    replyIndex: number;
    isPicked: boolean;
    disabled: boolean;
    onToggle: () => void;
  }

  const { choice, replyIndex, isPicked, disabled, onToggle }: Props = $props();

  const checkboxId = $props.id();
</script>

<!-- biome-ignore lint/a11y/noLabelWithoutControl: ReplyBody renders the reply text as the label content -->
<label
  for={checkboxId}
  class={cn(
    "flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left",
    EASE,
    isPicked ? "bg-muted/70 dark:bg-muted/50" : "hover:bg-muted/70 dark:hover:bg-muted/50",
  )}
>
  <ReplyBody {choice} {replyIndex} />
  <Checkbox
    id={checkboxId}
    class="mr-2 ml-auto"
    checked={isPicked}
    {disabled}
    onCheckedChange={onToggle}
  />
</label>
