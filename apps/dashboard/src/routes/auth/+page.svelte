<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import { CONNECT_INVITE_PARAM } from "$lib/analytics/bearerUrls";
  import { previewContinuation } from "$lib/components/agents/previewLink";
  import { LoginForm } from "$lib/components/auth";
  import { connectInviteFromUrl } from "$lib/components/auth/connectInvite";
  import { returnPathFromUrl } from "$lib/components/auth/returnPath";
  import { inviteInvalidReason } from "$lib/components/connect/join/joinErrors";
  import { APIClient, eq } from "$lib/effect";

  const { data }: PageProps = $props();

  const continueTo = $derived(
    previewContinuation(page.url.searchParams.get("preview"), page.url) ??
      Option.getOrUndefined(returnPathFromUrl(page.url)),
  );
  const connectInvite = $derived(Option.getOrUndefined(connectInviteFromUrl(page.url)));

  const showInvalidInvite = () =>
    toast.error(m.auth_invalid_invite_title(), {
      description: m.auth_invalid_invite_description(),
    });

  const dropConnectInvite = () => {
    const url = new URL(page.url);
    url.searchParams.delete(CONNECT_INVITE_PARAM);
    replaceState(url, page.state);
  };

  const connectInviteQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["connectInvite", connectInvite],
      enabled: connectInvite !== undefined,
      retry: false,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        return yield* client.ConnectInvite.getConnectInvite({
          path: { token: connectInvite ?? "" },
        });
      }),
    }),
  );

  const claimConnectInvite = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["connect", "claimInvite"],
      mutationFn: (token: string) =>
        Effect.gen(function* () {
          const client = yield* APIClient;

          return yield* client.ConnectInviteClaim.claimConnectInvite({ path: { token } });
        }),
      onError: (error) => {
        if (Option.isNone(inviteInvalidReason(error))) return;

        showInvalidInvite();
        dropConnectInvite();
      },
    }),
  );

  onMount(() => {
    if (page.url.searchParams.get("er") === "noinvite") showInvalidInvite();
    if (connectInvite) claimConnectInvite.mutate(connectInvite);
  });
</script>

<LoginForm {continueTo} {connectInvite} email={data.email} />

{#if connectInvite && connectInviteQuery.data?._tag === "open"}
  <p class="mt-6 text-center text-sm text-muted-foreground" data-testid="auth-connect-invite-line">
    {m.connect_conversion_sign_in_line({ workspace: connectInviteQuery.data.hostWorkspaceName })}
  </p>
{/if}
