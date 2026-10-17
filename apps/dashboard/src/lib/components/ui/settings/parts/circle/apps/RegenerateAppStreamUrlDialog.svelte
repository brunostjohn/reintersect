<script lang="ts">
  import type { AppStreamSettingsRowData } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, Button, buttonVariants, copyTextToClipboard } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { watch } from "runed";
  import CopyFeedbackButton from "$lib/components/copyFeedback/CopyFeedbackButton.svelte";
  import { eq } from "$lib/effect";
  import { rotateAppStreamUrl } from "./appStreamApi";

  interface Props {
    open: boolean;
    slug: string;
    stream: Pick<AppStreamSettingsRowData, "id" | "name">;
    onOpenChange: (open: boolean) => void;
  }

  const { open, slug, stream, onOpenChange }: Props = $props();

  const rotate = createMutation(() =>
    eq.mutationOptions({
      mutationFn: () => rotateAppStreamUrl({ slug, streamId: stream.id }),
    }),
  );

  watch(
    () => open,
    (isOpen) => {
      if (!isOpen) return;

      rotate.reset();
    },
  );
</script>

<AlertDialog.Root {open} {onOpenChange}>
  <AlertDialog.Content escapeKeydownBehavior={rotate.isPending ? "ignore" : "close"}>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.settings_circle_apps_regenerate_title()}</AlertDialog.Title>
      <AlertDialog.Description>
        {m.settings_circle_apps_regenerate_description()}
      </AlertDialog.Description>
    </AlertDialog.Header>

    {#if rotate.data !== undefined}
      {@const url = rotate.data}
      <div class="rounded-md border bg-muted/40 p-3">
        <code data-testid="app-stream-url" class="block break-all font-mono text-[13px]"
          >{url}</code
        >
      </div>
      <AlertDialog.Footer>
        <Button variant="outline" onclick={() => onOpenChange(false)}
          >{m.common_actions_done()}</Button
        >
        <CopyFeedbackButton
          class="bg-brand-600 text-white hover:bg-brand-700"
          iconTone="inherit"
          label={m.settings_circle_apps_copy_url()}
          errorToast={m.settings_circle_apps_copy_url_failed()}
          copy={() => copyTextToClipboard(url)}
        >
          {m.settings_circle_apps_copy_url()}
        </CopyFeedbackButton>
      </AlertDialog.Footer>
    {:else}
      {#if rotate.isError}
        <p class="text-sm text-destructive" role="alert">
          {m.settings_circle_apps_regenerate_failed()}
        </p>
      {/if}
      <AlertDialog.Footer>
        <AlertDialog.Cancel disabled={rotate.isPending}>
          {m.settings_circle_apps_regenerate_keep()}
        </AlertDialog.Cancel>
        <AlertDialog.Action
          class={buttonVariants({ variant: "destructive" })}
          disabled={rotate.isPending}
          onclick={() => rotate.mutate(undefined)}
        >
          {#if rotate.isPending}
            <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
            {m.settings_circle_apps_regenerating()}
          {:else}
            {m.settings_circle_apps_regenerate_url()}
          {/if}
        </AlertDialog.Action>
      </AlertDialog.Footer>
    {/if}
  </AlertDialog.Content>
</AlertDialog.Root>
