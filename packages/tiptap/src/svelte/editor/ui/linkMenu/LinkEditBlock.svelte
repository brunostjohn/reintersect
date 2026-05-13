<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { Button, cn, Input, Label } from "@reintersect/ui";

  interface LinkEditorProps extends HTMLAttributes<HTMLDivElement> {
    defaultUrl?: string;
    defaultText?: string;
    onSave: (url: string, text?: string) => void;
  }

  const { defaultUrl, defaultText, onSave, class: className, ...rest }: LinkEditorProps = $props();

  // svelte-ignore state_referenced_locally
  let url = $state(defaultUrl);
  // svelte-ignore state_referenced_locally
  let text = $state(defaultText);
  let formRef = $state<HTMLDivElement | null>(null);

  const handleSave = (event: Event) => {
    event.preventDefault();
    if (!formRef) return;

    const inputs = Array.from(formRef.querySelectorAll("input"));
    const isValid = inputs.every((input) => input.checkValidity());

    if (isValid && url) {
      onSave(url, text);
      return;
    }

    inputs.forEach((input) => {
      if (!input.checkValidity()) {
        input.reportValidity();
      }
    });
  };
</script>

<div {...rest} bind:this={formRef}>
  <div class={cn("space-y-4", className)}>
    <div class="space-y-1">
      <Label>URL</Label>
      <Input type="url" required placeholder="Enter URL" bind:value={url} />
    </div>

    <div class="space-y-1">
      <Label>Display Text (optional)</Label>
      <Input type="text" placeholder="Enter display text" bind:value={text} />
    </div>

    <div class="flex justify-end space-x-2">
      <Button type="button" onclick={handleSave}>Save</Button>
    </div>
  </div>
</div>
