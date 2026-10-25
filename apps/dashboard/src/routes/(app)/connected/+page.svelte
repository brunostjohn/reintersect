<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { useTimeout } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createQuery } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import {
    clearPendingConnectInvite,
    pendingConnectInvite,
  } from "$lib/components/auth/connectInvite";
  import {
    CONVERTED_CIRCLE_WAIT,
    convertedCircleSlug,
    withConnectedWelcome,
  } from "$lib/components/connect/connectedLanding";
  import { useZeroQuery } from "$lib/components/zero";
  import { APIClient, eq } from "$lib/effect";
  import { useTitle } from "$lib/hooks";

  const inviteToken = pendingConnectInvite();

  const connectedQuery = useZeroQuery(() => queries.connect.mine());
  const inviteQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["connectInvite", Option.getOrNull(inviteToken)],
      enabled: Option.isSome(inviteToken),
      retry: false,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        const token = yield* inviteToken;

        return yield* client.ConnectInvite.getConnectInvite({ path: { token } });
      }),
    }),
  );
  const inviteSettled = $derived(Option.isNone(inviteToken) || !inviteQuery.isPending);
  const slug = $derived(
    inviteSettled
      ? convertedCircleSlug(
          connectedQuery.current ?? [],
          Option.fromNullable(inviteQuery.data?.connectionId),
        )
      : Option.none(),
  );

  const fallback = useTimeout(() => ({
    time: CONVERTED_CIRCLE_WAIT,
    autoStart: true,
    execute: () => {
      clearPendingConnectInvite();
      void goto(
        Option.match(inviteToken, {
          onNone: () => resolve("/"),
          onSome: (token) => resolve("/connect/join/[token]/reintersect", { token }),
        }),
        { replaceState: true },
      );
    },
  }));

  $effect(() => {
    if (Option.isNone(slug)) return;

    fallback.stop();
    clearPendingConnectInvite();
    void goto(withConnectedWelcome(resolve("/(app)/circles/[slug]", { slug: slug.value })), {
      replaceState: true,
    });
  });

  useTitle((titleStore) => {
    titleStore.title = m.connect_conversion_landing_page_title();
  });
</script>

<div
  class="flex min-h-48 items-center justify-center gap-2 text-muted-foreground"
  role="status"
  aria-live="polite"
>
  <LoaderCircle aria-hidden="true" class="size-5 animate-spin" />
  <span>{m.connect_conversion_landing_opening()}</span>
</div>
