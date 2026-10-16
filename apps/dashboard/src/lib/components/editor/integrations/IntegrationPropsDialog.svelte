<script lang="ts">
  import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
  import type { Effect } from "effect";
  import type {
    IntegrationInsertOutcome,
    IntegrationPropsPrimitive,
  } from "$lib/components/editor/adapters/integrationInsert";
  import type { PropsForm } from "$lib/components/editor/adapters/integrationPropsForm";
  import type { IntegrationBlocksRPCClient } from "$lib/effect";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, Dialog } from "@reintersect/ui";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { createMutation } from "@tanstack/svelte-query";
  import { Either, Record } from "effect";
  import { untrack } from "svelte";
  import {
    initialPropsValues,
    propsFromValues,
  } from "$lib/components/editor/adapters/integrationPropsForm";
  import { eq } from "$lib/effect";
  import IntegrationPropsFields from "./IntegrationPropsFields.svelte";

  interface Props {
    app: { readonly appId: string; readonly name: string; readonly iconUrl?: string };
    blockTitle: string;
    blockDescription?: string;
    form: PropsForm;
    insert: (
      props: Readonly<Record<string, IntegrationPropsPrimitive>>,
    ) => Effect.Effect<IntegrationInsertOutcome, never, IntegrationBlocksRPCClient>;
    onResult: (attrs: IntegrationBlockAttrs | undefined) => void;
    onClosed?: () => void;
  }

  const { app, blockTitle, blockDescription, form, insert, onResult, onClosed }: Props = $props();

  const idPrefix = $props.id();

  let open = $state(true);
  let settled = $state(false);
  let values = $state(untrack(() => initialPropsValues(form)));
  let issues = $state<Readonly<Record<string, string>>>({});
  let failure = $state<string>();

  const settle = (attrs: IntegrationBlockAttrs | undefined) => {
    if (settled) return;

    settled = true;
    open = false;
    onResult(attrs);
  };

  const insertion = createMutation(() =>
    eq.mutationOptions({
      mutationFn: (props: Readonly<Record<string, IntegrationPropsPrimitive>>) => insert(props),
      onSuccess: (outcome) => {
        if (outcome._tag === "Inserted") return settle(outcome.attrs);

        failure = outcome.message;
        issues = outcome._tag === "Invalid" ? outcome.issues : {};
      },
    }),
  );

  const handleOpenChange = (next: boolean) => {
    if (next || insertion.isPending) return;

    settle(undefined);
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    Either.match(propsFromValues(form, values), {
      onLeft: (problems) => {
        issues = Record.map(problems, (problem) =>
          problem === "number"
            ? m.integration_blocks_props_number()
            : m.integration_blocks_props_required(),
        );
      },
      onRight: (props) => {
        issues = {};
        failure = undefined;
        insertion.mutate(props);
      },
    });
  };
</script>

<Dialog.Root
  {open}
  onOpenChange={handleOpenChange}
  onOpenChangeComplete={(next) => {
    if (!next) onClosed?.();
  }}
>
  <Dialog.Content
    class="max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto overscroll-contain"
    hideClose={insertion.isPending || !form.readable}
    escapeKeydownBehavior={insertion.isPending ? "ignore" : "close"}
    interactOutsideBehavior={insertion.isPending ? "ignore" : "close"}
  >
    <Dialog.Header class="flex-row items-center gap-3 space-y-0 pe-6 text-left">
      <OrgAvatarWrapper
        src={app.iconUrl}
        name={app.name}
        orgId={app.appId}
        class="size-9 shrink-0"
        fallbackClass="text-xs"
      />
      <div class="flex min-w-0 flex-col gap-0.5">
        <Dialog.Title class="line-clamp-2 text-pretty leading-snug">
          {m.integration_blocks_props_title({ block: blockTitle })}
        </Dialog.Title>
        <Dialog.Description class="line-clamp-2">
          {#if form.readable}
            {blockDescription ?? m.integration_blocks_props_description({ app: app.name })}
          {:else}
            {m.integration_blocks_props_unreadable()}
          {/if}
        </Dialog.Description>
      </div>
    </Dialog.Header>

    {#if form.readable}
      <form class="flex flex-col gap-6" autocomplete="off" onsubmit={submit} novalidate>
        <IntegrationPropsFields
          {idPrefix}
          fields={form.fields}
          {values}
          {issues}
          disabled={insertion.isPending}
          onchange={(key, value) => {
            values = { ...values, [key]: value };
          }}
        />

        {#if failure}
          <p class="text-pretty text-[13px] text-destructive" role="alert">{failure}</p>
        {/if}

        <Dialog.Footer class="gap-2 sm:space-x-0">
          <Button
            type="button"
            variant="outline"
            disabled={insertion.isPending}
            onclick={() => handleOpenChange(false)}
          >
            {m.common_actions_cancel()}
          </Button>
          <Button
            type="submit"
            class="bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80"
            disabled={insertion.isPending}
          >
            {#if insertion.isPending}
              <LoaderCircle class="size-4 motion-safe:animate-spin" aria-hidden="true" />
            {/if}
            {m.integration_blocks_props_submit()}
          </Button>
        </Dialog.Footer>
      </form>
    {:else}
      <Dialog.Footer>
        <Button type="button" variant="outline" onclick={() => handleOpenChange(false)}>
          {m.common_actions_close()}
        </Button>
      </Dialog.Footer>
    {/if}
  </Dialog.Content>
</Dialog.Root>
