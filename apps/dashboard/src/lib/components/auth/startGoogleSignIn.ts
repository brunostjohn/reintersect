import type { GoogleSignInContext } from "$lib/components/auth/types";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/sveltekit";
import { toast } from "svelte-sonner";
import { resolve } from "$app/paths";
import { auth } from "$lib/authClient";
import { refreshConnectInviteClaim } from "$lib/components/auth/connectInviteClaim";
import { stashGoogleSignInContext } from "$lib/components/auth/googleSignIn";

export const startGoogleSignIn = async (context: GoogleSignInContext) => {
  try {
    if (context.connectInvite) await refreshConnectInviteClaim(context.connectInvite);
    stashGoogleSignInContext(context);

    const callbackURL = new URL(resolve("/auth/google/complete"), window.location.href).href;
    const { error } = await auth.signIn.social({
      provider: "google",
      callbackURL,
      errorCallbackURL: callbackURL,
    });

    if (error) throw error;

    return true;
  } catch (error) {
    captureException(error);
    toast.error(m.auth_login_google_start_failed());

    return false;
  }
};
