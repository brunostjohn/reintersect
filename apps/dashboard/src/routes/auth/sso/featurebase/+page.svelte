<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { API_URL } from "$lib/constants";
  import { APIClient, eq } from "$lib/effect";
  import { useIsDesktop } from "$lib/hooks";
  import { leaveAppForUrl, standardErrorHandler } from "$lib/utils";

  const isDesktop = useIsDesktop();

  const openFeaturebaseFromDesktopMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["openFeaturebaseFromDesktop"],
      mutationFn: Effect.fnUntraced(function* (_: void) {
        const client = yield* APIClient;

        const { token } = yield* client.Members.featurebaseSSORedirect({
          urlParams: { justReturnToken: Option.some(true), return_to: Option.none() },
        }).pipe(Effect.andThen(Option.fromNullable));

        const url = new URL("https://roadmap.reintersect.com/api/v1/auth/access/jwt");
        const returnTo = new URLSearchParams(window.location.search).get("return_to");
        if (returnTo) url.searchParams.set("return_to", returnTo);
        url.searchParams.set("jwt", token);

        yield* Effect.promise(() => leaveAppForUrl(url.toString()));
      }),
    }),
  );

  // The SSO bounce endpoint authenticates via the session cookie, which the
  // system browser doesn't share with the desktop app. On desktop we fetch the
  // JWT from inside the app (the renderer carries the cookie) and hand the
  // browser a self-contained token URL instead.
  const openFeaturebaseFromDesktop = async () => {
    try {
      await openFeaturebaseFromDesktopMutation.mutateAsync();
    } catch (error) {
      standardErrorHandler(m.auth_featurebase_open_failed(), error);
    } finally {
      // The desktop window stays on the SPA — bring it back somewhere useful.
      void goto(resolve("/"));
    }
  };

  onMount(() => {
    if (isDesktop.current) {
      void openFeaturebaseFromDesktop();
      return;
    }

    void leaveAppForUrl(`${API_URL}/member/featurebase/sso${window.location.search}`);
  });
</script>
