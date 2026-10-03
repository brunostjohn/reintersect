<script module lang="ts">
  import Globe from "@lucide/svelte/icons/globe";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";

  const VISIBILITIES = [
    {
      value: "public",
      title: m.slack_import_circle_public(),
      description: m.sidebar_circles_form_open_description(),
      icon: Globe,
    },
    {
      value: "private",
      title: m.slack_import_circle_private(),
      description: m.sidebar_circles_form_closed_description(),
      icon: Lock,
    },
  ] as const;
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { CircleVisibility } from "./types";
  import { Button, cn, Input, Label, RadioGroup, ResponsiveDialog } from "@reintersect/ui";
  import EmojiPicker from "$lib/components/ui/EmojiPicker.svelte";
  import { CIRCLE_NAME_MAX_LENGTH, DEFAULT_CIRCLE_EMOJI } from "./circleDraftGroup";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    open: boolean;
    onCancelled: () => void;
  }

  let { open = $bindable(), onCancelled }: Props = $props();

  const { ui, actions } = useWorkbench();
  const id = $props.id();

  let name = $state("");
  let emoji = $state(DEFAULT_CIRCLE_EMOJI);
  let visibility = $state<CircleVisibility>("public");
  let created = $state(false);

  const named = $derived(name.trim().length > 0);

  const focusOnOpen: Attachment<HTMLInputElement> = (input) => {
    input.focus();
  };

  const chooseVisibility = (next: string) => {
    visibility = next === "private" ? "private" : "public";
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!named) return;

    ui.open({ kind: "circle", key: actions.addCircle({ name, emoji, visibility }) });
    created = true;
    open = false;
  };

  const settle = () => {
    if (created) ui.focus.toHeading();
    else onCancelled();

    name = "";
    emoji = DEFAULT_CIRCLE_EMOJI;
    visibility = "public";
    created = false;
  };
</script>

<ResponsiveDialog.Root bind:open drawerRepositionInputs={false}>
  <ResponsiveDialog.Content
    class="gap-0 p-0 sm:max-w-md sm:rounded-xl"
    onClosed={settle}
    dialogOnOpenAutoFocus={(event) => event.preventDefault()}
    dialogOnCloseAutoFocus={(event) => event.preventDefault()}
  >
    <form class="flex flex-col" onsubmit={submit}>
      <ResponsiveDialog.Header class="space-y-1.5 p-5 pb-4 text-left" dialogClass="pr-12">
        <ResponsiveDialog.Title class="text-base">
          {m.slack_import_new_circle()}
        </ResponsiveDialog.Title>
        <ResponsiveDialog.Description class="text-sm">
          {m.slack_import_new_circle_description()}
        </ResponsiveDialog.Description>
      </ResponsiveDialog.Header>

      <div class="flex flex-col gap-4 px-5">
        <div class="flex items-center gap-2">
          <EmojiPicker
            randomDefaultEmoji={false}
            formProps={{ "aria-label": m.slack_import_new_circle_emoji_label() }}
            bind:value={() => emoji, (picked) => (emoji = picked ?? DEFAULT_CIRCLE_EMOJI)}
          />
          <Label for="{id}-name" class="sr-only">
            {m.slack_import_bulk_new_circle_placeholder()}
          </Label>
          <Input
            id="{id}-name"
            bind:value={name}
            maxlength={CIRCLE_NAME_MAX_LENGTH}
            placeholder={m.slack_import_circle_name_placeholder()}
            autocomplete="off"
            class="min-w-0 flex-1"
            {@attach focusOnOpen}
          />
        </div>

        <div class="flex flex-col gap-2">
          <p id="{id}-visibility" class="text-[13px] font-medium leading-5">
            {m.sidebar_circles_form_visibility_label()}
          </p>
          <RadioGroup.Root
            bind:value={() => visibility, chooseVisibility}
            aria-labelledby="{id}-visibility"
            class="gap-0"
          >
            {#each VISIBILITIES as option (option.value)}
              <RadioGroup.Item
                value={option.value}
                aria-labelledby="{id}-{option.value}"
                aria-describedby="{id}-{option.value}-description"
                class="group -mt-px rounded-none text-left outline-none first:mt-0 first:rounded-t-md last:rounded-b-md focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring"
              >
                {#snippet child({ checked })}
                  <span
                    class={cn(
                      "relative flex flex-col gap-0.5 border border-border/70 p-3 pr-9 transition-colors group-first:rounded-t-md group-last:rounded-b-md",
                      checked && "z-[1] border-foreground/30 bg-muted/40",
                    )}
                  >
                    <span
                      id="{id}-{option.value}"
                      class={cn(
                        "flex items-center gap-2 text-[13px] font-medium leading-5",
                        !checked && "text-muted-foreground",
                      )}
                    >
                      <option.icon class="size-3.5" aria-hidden="true" />
                      {option.title}
                    </span>
                    <span
                      id="{id}-{option.value}-description"
                      class="text-pretty text-xs leading-[1.35] text-muted-foreground"
                    >
                      {option.description}
                    </span>
                    <span
                      class="absolute right-3 top-3 flex size-4 items-center justify-center rounded-full border border-border"
                      aria-hidden="true"
                    >
                      {#if checked}
                        <span class="size-2 rounded-full bg-foreground"></span>
                      {/if}
                    </span>
                  </span>
                {/snippet}
              </RadioGroup.Item>
            {/each}
          </RadioGroup.Root>
        </div>
      </div>

      <ResponsiveDialog.Footer
        class="gap-2 p-5 pt-4 sm:items-center"
        drawerClass="flex-row-reverse justify-end pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        <Button variant="ghost" onclick={() => (open = false)}>
          {m.common_actions_cancel()}
        </Button>
        <Button
          type="submit"
          class="min-h-11 bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80 sm:min-h-10"
          disabled={!named}
        >
          {m.slack_import_bulk_new_circle_confirm()}
        </Button>
      </ResponsiveDialog.Footer>
    </form>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
