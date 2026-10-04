<script lang="ts">
  import CheckIcon from "@lucide/svelte/icons/check";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import XIcon from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Separator } from "@reintersect/ui";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { Effect, Schema } from "effect";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { auth } from "$lib/authClient";
  import { BrandHeader } from "$lib/components";
  import { eq, McpRPCClient } from "$lib/effect";
  import { useTitle } from "$lib/hooks";
  import { dev, leaveAppForUrl, wrapApollo } from "$lib/utils";

  class McpConsentError extends Schema.TaggedError<McpConsentError>()("McpConsentError", {
    message: Schema.String,
    cause: Schema.optional(Schema.Unknown),
  }) {}

  const clientId = page.url.searchParams.get("client_id");
  const consentCode = page.url.searchParams.get("consent_code");

  let selectedOrgId = $state<string | null>(null);

  const clientQuery = createQuery(() =>
    eq.queryOptions({
      enabled: !!clientId,
      queryKey: ["mcpClientInfo", clientId],
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* McpRPCClient;

        return yield* client.GetMcpClientInfo({ clientId: clientId as string });
      }),
    }),
  );

  const orgsQuery = createQuery(() => ({
    queryKey: ["orgs"],
    queryFn: async () => {
      const { data, error } = await auth.organization.list();
      if (error) {
        captureException(new Error("Failed to get organizations", { cause: error }));
        throw new Error("Failed to get organizations");
      }
      return data;
    },
  }));

  const orgs = $derived(orgsQuery.data ?? []);
  const effectiveOrgId = $derived(selectedOrgId ?? orgs[0]?.id ?? null);
  const clientName = $derived(clientQuery.data?.name ?? m.auth_mcp_consent_unknown_client());

  const decideMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["mcpConsent"],
      mutationFn: Effect.fnUntraced(function* (accept: boolean) {
        if (accept) {
          const organizationId = effectiveOrgId;

          if (!(clientId && organizationId)) {
            return yield* new McpConsentError({ message: "Pick a workspace to continue" });
          }

          const client = yield* McpRPCClient;
          yield* client.SetMcpWorkspaceSelection({ clientId, organizationId });
        }

        const redirectURI = yield* Effect.tryPromise({
          try: async () => {
            const { data, error } = await auth.oauth2.consent({
              accept,
              ...(consentCode ? { consent_code: consentCode } : {}),
            });
            if (error) {
              throw new McpConsentError({
                message: error.message ?? "Failed to record your decision",
                cause: error,
              });
            }
            return data.redirectURI;
          },
          catch: (error) =>
            error instanceof McpConsentError
              ? error
              : new McpConsentError({ message: "Failed to record your decision", cause: error }),
        });

        yield* Effect.promise(() => leaveAppForUrl(redirectURI));
      }),
      onError: (error) => {
        captureException(error);
        toast.error(m.auth_login_request_failed(), {
          description: dev
            ? `${error instanceof Error ? error.message : m.auth_login_request_failed()}`
            : m.common_feedback_try_again_sentence(),
        });
      },
    }),
  );

  useTitle((titleStore) => {
    titleStore.title = m.auth_mcp_consent_page_title();
  });
</script>

<div class="flex flex-col gap-6">
  <BrandHeader>
    <div class="text-center text-sm text-muted-foreground">
      <span class="font-medium text-primary">{clientName}</span>
      {m.auth_mcp_consent_description()}
    </div>
  </BrandHeader>

  {#if orgsQuery.isPending}
    <div class="flex justify-center py-8">
      <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
    </div>
  {:else if orgsQuery.error}
    <div class="text-center text-sm text-destructive">{m.auth_mcp_consent_workspaces_failed()}</div>
  {:else if orgs.length === 0}
    <div class="flex flex-col gap-4 text-center text-sm text-muted-foreground">
      <p>{m.auth_mcp_consent_no_workspaces()}</p>
      <Button onclick={() => goto(resolve("/onboarding/workspace"))}
        >{m.auth_mcp_consent_set_up_workspace()}</Button
      >
    </div>
  {:else}
    <div class="flex flex-col gap-4">
      <div
        class="-mx-2 flex max-h-[min(22rem,50dvh)] flex-col gap-4 overflow-y-auto px-2 py-1 [scrollbar-width:thin]"
      >
        {#each orgs as org, i (org.id)}
          {@const isSelected = effectiveOrgId === org.id}
          <button
            type="button"
            onclick={() => {
            selectedOrgId = org.id;
          }}
            class="group flex items-center gap-4"
            aria-pressed={isSelected}
          >
            <OrgAvatarWrapper
              src={wrapApollo(org.logo)}
              srcset={buildAvatarSrcset({
                image: org.logo,
                imageTransformedAt: org.imageTransformedAt,
              })}
              sizes="32px"
              name={org.name}
              orgId={org.id}
              class="size-8"
              fallbackClass="text-xs"
            />
            <p
              class={cn(
              "transition-all group-hover:text-primary",
              isSelected ? "text-primary" : "text-muted-foreground",
            )}
            >
              {org.name}
            </p>
            <CheckIcon
              class={cn(
              "ml-auto size-4 transition-all",
              isSelected ? "text-primary" : "text-transparent",
            )}
            />
          </button>
          {@const isLast = i === orgs.length - 1}
          {#if !isLast}
            <div
              aria-hidden="true"
              class="align-center pointer-events-none flex w-full max-w-full items-center justify-center overflow-hidden px-8"
            >
              <Separator />
            </div>
          {/if}
        {/each}
      </div>

      <div class="mt-4 flex flex-col gap-3">
        <Button
          class="w-full bg-brand-700 text-white hover:bg-brand-600"
          disabled={decideMutation.isPending || !effectiveOrgId || !clientId}
          onclick={() => decideMutation.mutate(true)}
        >
          {#if decideMutation.isPending && decideMutation.variables === true}
            <LoaderCircle class="animate-spin" />
            {m.auth_mcp_consent_connecting()}
          {:else}
            {m.auth_mcp_consent_allow()}
          {/if}
        </Button>
        <Button
          variant="ghost"
          class="w-full text-muted-foreground"
          disabled={decideMutation.isPending}
          onclick={() => decideMutation.mutate(false)}
        >
          {#if decideMutation.isPending && decideMutation.variables === false}
            <LoaderCircle class="animate-spin" />
            {m.auth_mcp_consent_cancelling()}
          {:else}
            <XIcon class="size-4" />
            {m.auth_mcp_consent_deny()}
          {/if}
        </Button>
      </div>
    </div>
  {/if}
</div>
