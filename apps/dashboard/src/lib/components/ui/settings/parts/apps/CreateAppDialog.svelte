<script lang="ts">
  import type { CreateAppResult } from "./types";
  import Cloud from "@lucide/svelte/icons/cloud";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Plus from "@lucide/svelte/icons/plus";
  import Server from "@lucide/svelte/icons/server";
  import { isReservedAppName } from "@reintersect/backend/client";
  import { m } from "@reintersect/copy/messages";
  import { Button, Dialog, Input, Label, Textarea } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect, Redacted } from "effect";
  import { toast } from "svelte-sonner";
  import { resolve } from "$app/paths";
  import { gotoWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { AppsRPCClient, eq } from "$lib/effect";
  import AppIconPicker from "./AppIconPicker.svelte";
  import { appsFailureLine } from "./appFailures";
  import { setAppIconImage } from "./appIcon";
  import { isHttpsUrl, isValidAppSlug, slugFromName } from "./appInputs";
  import ChoiceCards from "./ChoiceCards.svelte";
  import SecretReveal from "./SecretReveal.svelte";

  const HOSTING_OPTIONS = [
    {
      value: "reintersect" as const,
      icon: Cloud,
      title: m.apps_hosting_reintersect(),
      description: m.apps_create_hosting_reintersect_description(),
    },
    {
      value: "self" as const,
      icon: Server,
      title: m.apps_hosting_self(),
      description: m.apps_create_hosting_self_description(),
    },
  ];

  interface CreatedApp {
    readonly appId: string;
    readonly clientId: string;
    readonly clientSecret: string;
    readonly signingSecret: string;
  }

  let open = $state(false);
  let name = $state("");
  let slugDraft = $state<string | null>(null);
  let hosting = $state<"reintersect" | "self">("reintersect");
  let endpointUrl = $state("");
  let description = $state("");
  let icon = $state<Blob | null>(null);
  let invalid = $state<string | null>(null);
  let created = $state<CreatedApp | null>(null);

  const slug = $derived(slugDraft ?? slugFromName(name));

  const setIcon = createMutation(() =>
    eq.mutationOptions({
      mutationFn: setAppIconImage,
      onError: () => {
        toast.error(m.apps_icon_save_failed());
      },
    }),
  );

  const createApp = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* AppsRPCClient;

        return yield* client.CreateApp({
          name: name.trim(),
          slug,
          hosting,
          ...(description.trim() ? { description: description.trim() } : {}),
          ...(hosting === "self" && endpointUrl.trim() ? { endpointUrl: endpointUrl.trim() } : {}),
        });
      }),
      onSuccess: (result: CreateAppResult) => {
        created = {
          appId: result.app.id,
          clientId: result.app.clientId,
          clientSecret: Redacted.value(result.clientSecret),
          signingSecret: Redacted.value(result.signingSecret),
        };

        if (icon !== null) setIcon.mutate({ appId: result.app.id, image: icon });
      },
    }),
  );

  const failure = $derived(
    createApp.isError ? appsFailureLine(createApp.error, m.apps_create_failed()) : null,
  );

  const reset = () => {
    name = "";
    slugDraft = null;
    hosting = "reintersect";
    endpointUrl = "";
    description = "";
    icon = null;
    invalid = null;
    created = null;
    createApp.reset();
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && createApp.isPending) return;
    if (nextOpen) reset();

    open = nextOpen;
  };

  const validationError = () => {
    if (!name.trim()) return m.apps_create_name_required();
    if (isReservedAppName(name)) return m.apps_create_name_reserved();
    if (!isValidAppSlug(slug)) return m.apps_create_slug_invalid();
    if (hosting === "self" && endpointUrl.trim() && !isHttpsUrl(endpointUrl.trim())) {
      return m.apps_create_endpoint_invalid();
    }

    return null;
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    invalid = validationError();

    if (invalid === null) createApp.mutate(undefined);
  };

  const openCreatedApp = () => {
    if (created === null) return;

    const href = resolve(`/settings/developer/apps/${created.appId}`);

    open = false;
    gotoWithinSettings(href);
  };
</script>

<Button
  class="h-8 rounded-full bg-brand-600 px-3 text-[13px] text-white hover:bg-brand-700"
  onclick={() => handleOpenChange(true)}
>
  <Plus class="size-3.5" aria-hidden="true" />
  {m.apps_create_action()}
</Button>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
  <Dialog.Content
    class="max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto overscroll-contain"
    hideClose={createApp.isPending}
    escapeKeydownBehavior={createApp.isPending ? "ignore" : "close"}
    interactOutsideBehavior={createApp.isPending || created !== null ? "ignore" : "close"}
  >
    {#if created}
      <Dialog.Header>
        <Dialog.Title>{m.apps_create_saved_title({ name: name.trim() })}</Dialog.Title>
        <Dialog.Description>{m.apps_create_saved_description()}</Dialog.Description>
      </Dialog.Header>
      <SecretReveal
        secrets={[
          {
            label: m.apps_credentials_client_id_label(),
            value: created.clientId,
            copyLabel: m.apps_credentials_copy_client_id(),
            secret: false,
          },
          {
            label: m.apps_credentials_client_secret_label(),
            value: created.clientSecret,
            copyLabel: m.apps_credentials_copy_client_secret(),
            secret: true,
          },
          {
            label: m.apps_credentials_signing_secret_label(),
            value: created.signingSecret,
            copyLabel: m.apps_credentials_copy_signing_secret(),
            secret: true,
          },
        ]}
      />
      <Dialog.Footer>
        <Button variant="outline" onclick={() => handleOpenChange(false)}>
          {m.common_actions_done()}
        </Button>
        <Button class="bg-brand-600 text-white hover:bg-brand-700" onclick={openCreatedApp}>
          {m.apps_create_open_app()}
        </Button>
      </Dialog.Footer>
    {:else}
      <Dialog.Header>
        <Dialog.Title>{m.apps_create_title()}</Dialog.Title>
        <Dialog.Description>{m.apps_create_description()}</Dialog.Description>
      </Dialog.Header>

      <form class="space-y-5" autocomplete="off" onsubmit={submit} novalidate>
        <AppIconPicker name={name.trim()} bind:icon disabled={createApp.isPending}>
          <div class="min-w-0 flex-1 space-y-2">
            <Label for="create-app-name">{m.apps_create_name_label()}</Label>
            <Input
              id="create-app-name"
              bind:value={name}
              maxlength={80}
              placeholder={m.apps_create_name_placeholder()}
              disabled={createApp.isPending}
            />
          </div>
        </AppIconPicker>

        <div class="space-y-2">
          <Label for="create-app-slug">{m.apps_create_slug_label()}</Label>
          <Input
            id="create-app-slug"
            value={slug}
            oninput={(event) => (slugDraft = event.currentTarget.value.toLowerCase())}
            maxlength={32}
            class="font-mono"
            autocapitalize="none"
            spellcheck={false}
            aria-describedby="create-app-slug-hint"
            disabled={createApp.isPending}
          />
          <p id="create-app-slug-hint" class="text-xs text-muted-foreground">
            {m.apps_create_slug_hint()}
          </p>
        </div>

        <ChoiceCards
          legend={m.apps_create_hosting_label()}
          name="app-hosting"
          options={HOSTING_OPTIONS}
          bind:value={hosting}
          disabled={createApp.isPending}
        />

        {#if hosting === "self"}
          <div class="space-y-2">
            <Label for="create-app-endpoint">{m.apps_create_endpoint_label()}</Label>
            <Input
              id="create-app-endpoint"
              type="url"
              inputmode="url"
              bind:value={endpointUrl}
              placeholder="https://example.com/api/reintersect"
              autocapitalize="none"
              spellcheck={false}
              aria-describedby="create-app-endpoint-hint"
              disabled={createApp.isPending}
            />
            <p id="create-app-endpoint-hint" class="text-xs text-muted-foreground">
              {m.apps_create_endpoint_hint()}
            </p>
          </div>
        {/if}

        <div class="space-y-2">
          <Label for="create-app-description">{m.apps_create_description_label()}</Label>
          <Textarea
            id="create-app-description"
            bind:value={description}
            maxlength={500}
            rows={2}
            disabled={createApp.isPending}
          />
        </div>

        {#if invalid ?? failure}
          <p class="text-sm text-destructive" role="alert">{invalid ?? failure}</p>
        {/if}

        <Dialog.Footer>
          <Button
            type="button"
            variant="outline"
            disabled={createApp.isPending}
            onclick={() => handleOpenChange(false)}
          >
            {m.common_actions_cancel()}
          </Button>
          <Button type="submit" disabled={createApp.isPending}>
            {#if createApp.isPending}
              <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
            {/if}
            {m.apps_create_submit()}
          </Button>
        </Dialog.Footer>
      </form>
    {/if}
  </Dialog.Content>
</Dialog.Root>
