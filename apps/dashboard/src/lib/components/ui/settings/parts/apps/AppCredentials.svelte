<script lang="ts">
  import type { AppDetail, AppRuntimeWarning } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, Button, Dialog } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect, Redacted } from "effect";
  import { IntegrationSection } from "$lib/components/ui/settings/parts/integrations";
  import { AppsRPCClient, eq } from "$lib/effect";
  import { appsFailureLine } from "./appFailures";
  import { formatAppDateTime } from "./appLabels";
  import CopyValue from "./CopyValue.svelte";
  import RuntimeWarningNotice from "./RuntimeWarningNotice.svelte";
  import SecretReveal from "./SecretReveal.svelte";

  type SecretKind = "client" | "signing";

  const SECRET_ROWS = [
    {
      kind: "client" as const,
      title: m.apps_credentials_client_secret_label(),
      detail: m.apps_credentials_client_secret_description(),
    },
    {
      kind: "signing" as const,
      title: m.apps_credentials_signing_secret_label(),
      detail: m.apps_credentials_signing_secret_description(),
    },
  ];

  interface Revealed {
    readonly kind: SecretKind;
    readonly value: string;
    readonly previousExpiresAt?: Date;
    readonly runtimeWarning?: AppRuntimeWarning;
  }

  interface Props {
    app: AppDetail;
  }

  const { app }: Props = $props();

  let confirming = $state<SecretKind | null>(null);
  let revealed = $state<Revealed | null>(null);

  const rotate = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (kind: SecretKind) {
        const client = yield* AppsRPCClient;

        if (kind === "client") {
          const rotated = yield* client.RotateAppClientSecret({ appId: app.id });

          return { kind, value: Redacted.value(rotated.clientSecret) } satisfies Revealed;
        }

        const rotated = yield* client.RotateAppSigningSecret({ appId: app.id });

        return {
          kind,
          value: Redacted.value(rotated.signingSecret),
          previousExpiresAt: rotated.previousExpiresAt,
          runtimeWarning: rotated.runtimeWarning,
        } satisfies Revealed;
      }),
      onSuccess: (result: Revealed) => {
        confirming = null;
        revealed = result;
      },
    }),
  );

  const rotateFailure = $derived(
    rotate.isError ? appsFailureLine(rotate.error, m.apps_credentials_rotate_failed()) : null,
  );
  const archived = $derived(app.archivedAt !== null);

  const requestRotation = (kind: SecretKind) => {
    rotate.reset();
    confirming = kind;
  };
</script>

<IntegrationSection
  title={m.apps_credentials_title()}
  description={m.apps_credentials_description()}
>
  <div class="divide-y divide-muted-foreground/20">
    <div class="px-4 py-4">
      <CopyValue
        label={m.apps_credentials_client_id_label()}
        value={app.clientId}
        copyLabel={m.apps_credentials_copy_client_id()}
      />
    </div>
    {#each SECRET_ROWS as row (row.kind)}
      <div class="flex items-center gap-4 px-4 py-3.5">
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium">{row.title}</p>
          <p class="mt-px text-[13px] text-muted-foreground">{row.detail}</p>
        </div>
        <Button
          variant="outline"
          class="h-8 shrink-0 rounded-full px-3 text-[13px]"
          disabled={archived}
          onclick={() => requestRotation(row.kind)}
        >
          {m.apps_credentials_rotate()}
        </Button>
      </div>
    {/each}
  </div>
</IntegrationSection>

<AlertDialog.Root
  open={confirming !== null}
  onOpenChange={(open) => {
    if (open || rotate.isPending) return;

    confirming = null;
  }}
>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>
        {confirming === "signing"
          ? m.apps_credentials_rotate_signing_title()
          : m.apps_credentials_rotate_client_title()}
      </AlertDialog.Title>
      <AlertDialog.Description>
        {confirming === "signing"
          ? m.apps_credentials_rotate_signing_description()
          : m.apps_credentials_rotate_client_description()}
      </AlertDialog.Description>
    </AlertDialog.Header>
    {#if rotateFailure}
      <p class="text-sm text-destructive" role="alert">{rotateFailure}</p>
    {/if}
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={rotate.isPending}
        >{m.common_actions_cancel()}</AlertDialog.Cancel
      >
      <Button
        disabled={rotate.isPending}
        onclick={() => {
          if (confirming) rotate.mutate(confirming);
        }}
      >
        {#if rotate.isPending}
          <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
          {m.apps_credentials_rotating()}
        {:else}
          {m.apps_credentials_rotate_confirm()}
        {/if}
      </Button>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

<Dialog.Root
  open={revealed !== null}
  onOpenChange={(open) => {
    if (!open) revealed = null;
  }}
>
  <Dialog.Content class="max-w-lg" interactOutsideBehavior="ignore">
    {#if revealed}
      <Dialog.Header>
        <Dialog.Title>
          {revealed.kind === "signing"
            ? m.apps_credentials_new_signing_title()
            : m.apps_credentials_new_client_title()}
        </Dialog.Title>
        <Dialog.Description>{m.apps_credentials_new_description()}</Dialog.Description>
      </Dialog.Header>
      <SecretReveal
        secrets={[
          {
            label:
              revealed.kind === "signing"
                ? m.apps_credentials_signing_secret_label()
                : m.apps_credentials_client_secret_label(),
            value: revealed.value,
            copyLabel:
              revealed.kind === "signing"
                ? m.apps_credentials_copy_signing_secret()
                : m.apps_credentials_copy_client_secret(),
            secret: true,
          },
        ]}
        note={revealed.previousExpiresAt
          ? m.apps_credentials_signing_overlap({
              time: formatAppDateTime(revealed.previousExpiresAt),
            })
          : undefined}
      />
      {#if revealed.runtimeWarning}
        <RuntimeWarningNotice warning={revealed.runtimeWarning} />
      {/if}
      <Dialog.Footer>
        <Button onclick={() => (revealed = null)}>{m.common_actions_done()}</Button>
      </Dialog.Footer>
    {/if}
  </Dialog.Content>
</Dialog.Root>
