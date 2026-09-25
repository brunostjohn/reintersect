<script lang="ts">
  import type { CustomEmojiScope } from "./types";
  import ImageUp from "@lucide/svelte/icons/image-up";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { CUSTOM_EMOJI_MEANING_MAX_LENGTH } from "@reintersect/effect/schema";
  import { isStandardEmojiShortcode } from "@reintersect/tiptap/isomorphic/emoji";
  import { Button, cn, Dialog, Input, Label } from "@reintersect/ui";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { APIClient, eq } from "$lib/effect";
  import {
    CUSTOM_EMOJI_NAME_ISSUE_COPY,
    normalizeCustomEmojiName,
    slugifyEmojiName,
    validateCustomEmojiName,
  } from "./customEmojiName";
  import {
    ACCEPTED_CUSTOM_EMOJI_TYPES,
    CUSTOM_EMOJI_UPLOAD_ISSUE_COPY,
    customEmojiUploadFailureLine,
    customEmojiUploadPayload,
    validateCustomEmojiFile,
  } from "./customEmojiUpload";

  interface CreateInput {
    readonly file: File;
    readonly name: string;
    readonly meaning: string;
  }

  interface Props {
    emojiScope: CustomEmojiScope;
    takenNames: ReadonlySet<string>;
    onOpenChange: (open: boolean) => void;
  }

  const { emojiScope, takenNames, onOpenChange }: Props = $props();

  const PREVIEW_SIZES = [16, 22, 48];

  let file = $state<File>();
  let name = $state("");
  let nameEdited = $state(false);
  let meaning = $state("");
  let dragging = $state(false);
  let failure = $state<string | null>(null);
  let fileInput = $state<HTMLInputElement | null>(null);

  const fileIssue = $derived(file ? validateCustomEmojiFile(file) : Option.none());
  const nameIssue = $derived(
    validateCustomEmojiName({ name, takenNames, isReserved: isStandardEmojiShortcode }),
  );
  const previewUrl = $derived(
    file && Option.isNone(fileIssue) ? URL.createObjectURL(file) : undefined,
  );
  const previewName = $derived(normalizeCustomEmojiName(name) || "emoji");
  const audience = $derived(
    emojiScope.kind === "circle"
      ? `Members of ${emojiScope.teamName} can use it.`
      : "Everyone in your workspace can use it.",
  );

  $effect(() => {
    const url = previewUrl;

    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  });

  const createEmoji = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (input: CreateInput) {
        const client = yield* APIClient;

        return yield* client.CustomEmoji.create({
          payload: customEmojiUploadPayload({
            ...input,
            teamId: emojiScope.kind === "circle" ? emojiScope.teamId : null,
          }),
        });
      }),
      onSuccess: () => {
        onOpenChange(false);
      },
      onError: (error) => {
        failure = customEmojiUploadFailureLine(error);
      },
    }),
  );

  const pending = $derived(createEmoji.isPending);
  const canSubmit = $derived(
    file !== undefined && Option.isNone(fileIssue) && Option.isNone(nameIssue) && !pending,
  );

  const pickFile = (next: File) => {
    file = next;
    failure = null;
    if (!nameEdited) name = slugifyEmojiName(next.name);
  };

  const handleFileChange = (event: Event & { currentTarget: HTMLInputElement }) => {
    const next = event.currentTarget.files?.[0];
    if (next) pickFile(next);

    event.currentTarget.value = "";
  };

  const handleDragOver = (event: DragEvent) => {
    event.preventDefault();
    dragging = true;
  };

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    dragging = false;

    const next = event.dataTransfer?.files[0];
    if (next) pickFile(next);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && pending) return;

    onOpenChange(nextOpen);
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!(file && canSubmit)) return;

    failure = null;
    createEmoji.mutate({ file, name: normalizeCustomEmojiName(name), meaning });
  };
</script>

{#snippet previewRow()}
  {#each PREVIEW_SIZES as size (size)}
    <CustomEmojiImage
      src={previewUrl}
      sizes={`${size}px`}
      name={previewName}
      style={`--emoji-size: ${size}px`}
    />
  {/each}
{/snippet}

<Dialog.Root open onOpenChange={handleOpenChange}>
  <Dialog.Content
    class="max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto overscroll-contain"
    hideClose={pending}
    escapeKeydownBehavior={pending ? "ignore" : "close"}
    interactOutsideBehavior={pending ? "ignore" : "close"}
  >
    <Dialog.Header>
      <Dialog.Title>Add emoji</Dialog.Title>
      <Dialog.Description>{audience}</Dialog.Description>
    </Dialog.Header>

    <form class="space-y-5" autocomplete="off" onsubmit={submit}>
      <fieldset
        class={cn(
          "flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-5 text-center transition-colors",
          dragging ? "border-foreground/40 bg-muted/50" : "border-muted-foreground/30",
        )}
        ondragover={handleDragOver}
        ondragleave={() => (dragging = false)}
        ondrop={handleDrop}
      >
        <legend class="sr-only">Emoji image</legend>
        {#if previewUrl}
          <div
            class="grid w-full grid-cols-2 overflow-hidden rounded-lg border border-muted-foreground/20"
            aria-label="Preview on light and dark backgrounds"
            role="img"
          >
            <div class="flex h-20 items-center justify-center gap-4 bg-white">
              {@render previewRow()}
            </div>
            <div class="dark flex h-20 items-center justify-center gap-4 bg-background">
              {@render previewRow()}
            </div>
          </div>
        {:else}
          <ImageUp class="size-5 text-muted-foreground" strokeWidth={1.75} />
          <p class="max-w-64 text-[13px] text-muted-foreground">
            Drop a square image here. PNG, JPEG, GIF, WebP or AVIF, up to 2 MB.
          </p>
        {/if}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onclick={() => fileInput?.click()}
        >
          {file ? "Choose another image" : "Choose an image"}
        </Button>
        <input
          bind:this={fileInput}
          type="file"
          accept={ACCEPTED_CUSTOM_EMOJI_TYPES.join(",")}
          class="sr-only"
          tabindex="-1"
          aria-hidden="true"
          onchange={handleFileChange}
        >
      </fieldset>

      {#if Option.isSome(fileIssue)}
        <p class="-mt-3 text-[13px] text-destructive" role="alert">
          {CUSTOM_EMOJI_UPLOAD_ISSUE_COPY[fileIssue.value]}
        </p>
      {/if}

      <div class="space-y-2">
        <Label for="custom-emoji-name">Name</Label>
        <Input
          id="custom-emoji-name"
          bind:value={name}
          maxlength={32}
          placeholder="e.g. shipit"
          class="font-mono"
          autocapitalize="none"
          spellcheck={false}
          disabled={pending}
          aria-invalid={name.length > 0 && Option.isSome(nameIssue)}
          aria-describedby="custom-emoji-name-hint"
          oninput={() => (nameEdited = true)}
        />
        <p
          id="custom-emoji-name-hint"
          class={cn(
            "text-[13px]",
            name.length > 0 && Option.isSome(nameIssue)
              ? "text-destructive"
              : "text-muted-foreground",
          )}
        >
          {#if name.length > 0 && Option.isSome(nameIssue)}
            {CUSTOM_EMOJI_NAME_ISSUE_COPY[nameIssue.value]}
          {:else if name.length > 0}
            Type <span class="font-mono text-foreground">:{previewName}:</span> to use it.
          {:else}
            Use 2 to 32 lowercase letters, numbers, - or _.
          {/if}
        </p>
      </div>

      <div class="space-y-2">
        <Label for="custom-emoji-meaning">
          What it means
          <span class="font-normal text-muted-foreground">Optional</span>
        </Label>
        <Input
          id="custom-emoji-meaning"
          bind:value={meaning}
          maxlength={CUSTOM_EMOJI_MEANING_MAX_LENGTH}
          placeholder="e.g. Shipped and celebrating"
          disabled={pending}
          aria-describedby="custom-emoji-meaning-hint"
        />
        <p id="custom-emoji-meaning-hint" class="text-[13px] text-muted-foreground">
          Helps Reintersect and newcomers read it the way your team does.
        </p>
      </div>

      {#if failure}
        <p class="text-sm text-destructive" role="alert">{failure}</p>
      {/if}

      <Dialog.Footer>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onclick={() => handleOpenChange(false)}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          class="bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80"
          disabled={!canSubmit}
        >
          {#if pending}
            <LoaderCircle class="size-4 animate-spin" />
            Adding…
          {:else}
            Add emoji
          {/if}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
