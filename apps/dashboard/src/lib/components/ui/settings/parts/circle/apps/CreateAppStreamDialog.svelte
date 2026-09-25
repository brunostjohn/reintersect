<script lang="ts">
  import type { AppStreamFormValues } from "./appStreamFormSchema";
  import { Dialog, Drawer, IsPhone } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect, Either } from "effect";
  import { watch } from "runed";
  import { toast } from "svelte-sonner";
  import { eq } from "$lib/effect";
  import AppStreamForm from "./AppStreamForm.svelte";
  import AppStreamSetupPanel from "./AppStreamSetupPanel.svelte";
  import { createAppStream, uploadAppStreamAvatar } from "./appStreamApi";

  interface Props {
    open: boolean;
    slug: string;
    circleName: string;
    onOpenChange: (open: boolean) => void;
  }

  interface CreatedStream {
    readonly url: string;
    readonly name: string;
    readonly avatarUploaded: boolean;
  }

  const { open, slug, circleName, onOpenChange }: Props = $props();

  const isPhone = new IsPhone();

  let created = $state<CreatedStream | null>(null);

  const title = $derived(created ? `${created.name} is ready` : "New app stream");
  const description = $derived.by(() => {
    if (created === null) return `Give a tool a URL that posts conversations into ${circleName}.`;

    const setup = "Paste this URL where the tool sends webhooks. Anyone with it can post here.";

    return created.avatarUploaded ? setup : `${setup} Edit the stream to add an avatar later.`;
  });

  const createStream = createMutation(() =>
    eq.mutationOptions({
      mutationFn: ({ avatar, ...fields }: AppStreamFormValues) =>
        Effect.gen(function* () {
          const { id, url } = yield* createAppStream({
            slug,
            ...fields,
            avatarToolkitSlug: avatar?._tag === "toolkit" ? avatar.slug : undefined,
          });
          const upload = yield* Effect.either(
            avatar?._tag === "file"
              ? uploadAppStreamAvatar({ slug, streamId: id, file: avatar.file })
              : Effect.void,
          );

          return { url, name: fields.name, avatarUploaded: Either.isRight(upload) };
        }),
      onSuccess: (stream: CreatedStream | undefined) => {
        created = stream ?? null;
        if (stream === undefined || stream.avatarUploaded) return;

        toast.error("Couldn't upload the avatar. Try again.");
      },
      onError: () => {
        toast.error("Couldn't create the stream. Try again.");
      },
    }),
  );

  watch(
    () => open,
    (isOpen) => {
      if (!isOpen) return;

      created = null;
      createStream.reset();
    },
  );
</script>

{#if isPhone.current}
  <Drawer.Root {open} {onOpenChange} fixed repositionInputs={false}>
    <Drawer.Content class="max-h-[90dvh] overflow-hidden border-0">
      <Drawer.Header class="shrink-0 text-left">
        <Drawer.Title>{title}</Drawer.Title>
        <Drawer.Description>{description}</Drawer.Description>
      </Drawer.Header>
      <div class="min-h-0 overflow-y-auto px-4 pb-6 pt-1">
        {@render content()}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root {open} {onOpenChange}>
    <Dialog.Content class="max-w-lg">
      <Dialog.Header>
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Description>{description}</Dialog.Description>
      </Dialog.Header>
      {@render content()}
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#snippet content()}
  {#if created}
    <AppStreamSetupPanel url={created.url} onDone={() => onOpenChange(false)} />
  {:else}
    <AppStreamForm
      mode="create"
      pending={createStream.isPending}
      onSubmit={(values) => createStream.mutate(values)}
      onCancel={() => onOpenChange(false)}
    />
  {/if}
{/snippet}
