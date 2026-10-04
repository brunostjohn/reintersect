<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { captureException } from "@sentry/sveltekit";
  import { Match } from "effect";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import {
    GOOGLE_SIGN_IN_ERROR_COPY,
    resolveGoogleCallbackOutcome,
    takeGoogleSignInContext,
  } from "$lib/components/auth/googleSignIn";
  import { createSignInCompletion } from "$lib/components/auth/signInCompletion";
  import AuthCheckLoading from "$lib/components/authGuard/AuthCheckLoading.svelte";

  const completion = createSignInCompletion();

  const failSignIn = async (outcome: keyof typeof GOOGLE_SIGN_IN_ERROR_COPY) => {
    toast.error(GOOGLE_SIGN_IN_ERROR_COPY[outcome]);
    await goto(resolve("/auth"));
  };

  const completeSignIn = async () => {
    const { inviteId, continueTo, connectInvite } = takeGoogleSignInContext();

    return await Match.value(resolveGoogleCallbackOutcome(page.url.searchParams.get("error"))).pipe(
      Match.when("waitlist_required", () =>
        goto(resolve("/auth/waitlist"), { state: { fromGoogle: true } }),
      ),
      Match.when("unverified_google_email", failSignIn),
      Match.when("failed", failSignIn),
      Match.when("proceed", () =>
        completion.complete({ method: "google", inviteId, continueTo, connectInvite }),
      ),
      Match.exhaustive,
    );
  };

  onMount(() => {
    void completeSignIn().catch(async (error) => {
      captureException(error);
      toast.error(m.auth_google_complete_failed());
      await goto(resolve("/auth"));
    });
  });
</script>

<AuthCheckLoading />
