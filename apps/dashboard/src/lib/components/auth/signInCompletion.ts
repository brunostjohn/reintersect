import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/sveltekit";
import { createMutation, useQueryClient } from "@tanstack/svelte-query";
import { Effect, Option } from "effect";
import { toast } from "svelte-sonner";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { analytics, type SignInMethod } from "$lib/analytics";
import { auth } from "$lib/authClient";
import { connectInviteDestination, followConnectInvite } from "$lib/components/auth/connectInvite";
import { safeReturnPath } from "$lib/components/auth/returnPath";
import { getAuthRedirectDestination } from "$lib/components/authGuard/decision";
import { createAuthQuery } from "$lib/components/authQuery";
import { ONBOARDING_FINISH_PATH_STORAGE_KEY } from "$lib/components/onboarding/useOnboardingFlow.svelte";
import { eq, InviteRPCClient } from "$lib/effect";
import { leaveAppForUrl } from "$lib/utils";

export const PENDING_INVITE_ID_STORAGE_KEY = "reintersect::pendingInviteId";

export interface SignInCompletionInput {
  readonly method: SignInMethod;
  readonly inviteId?: string | null;
  readonly continueTo?: string | null;
  readonly connectInvite?: string | null;
}

interface SignedInRoute {
  readonly connectInvite: string | null | undefined;
  readonly pendingInviteId: string | undefined;
  readonly returnPath: Option.Option<string>;
}

const SESSION_FAILED_COPY = {
  email_otp: m.auth_sign_in_failed(),
  google: m.auth_google_sign_in_failed(),
} satisfies Record<SignInMethod, string>;

const externalContinuation = (continueTo: string | null | undefined) =>
  Option.fromNullable(continueTo).pipe(
    Option.filter((url) => url !== "" && Option.isNone(safeReturnPath(url))),
  );

export const createSignInCompletion = () => {
  const queryClient = useQueryClient();
  const authQuery = createAuthQuery();
  const acceptInviteMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (inviteId: string) {
        const client = yield* InviteRPCClient;

        return yield* client.AcceptInvite({ id: inviteId });
      }),
    }),
  );

  const acceptInvite = async (inviteId: string) => {
    try {
      const result = await acceptInviteMutation.mutateAsync(inviteId);
      const organizationId = result.invitation?.organizationId;
      if (organizationId) await auth.organization.setActive({ organizationId });

      return Option.some({ landingPath: result.landingPath });
    } catch (error) {
      captureException(error);
      return Option.none();
    } finally {
      localStorage.removeItem(PENDING_INVITE_ID_STORAGE_KEY);
    }
  };

  const routeSignedIn = async ({ connectInvite, pendingInviteId, returnPath }: SignedInRoute) => {
    await queryClient.invalidateQueries({ queryKey: ["authContext"] });
    const { data } = await authQuery.refetch();
    const connectDestination = connectInviteDestination(data);

    if (connectInvite && connectDestination !== "sign_in") {
      await followConnectInvite({ token: connectInvite, destination: connectDestination });
      return;
    }

    const destination = getAuthRedirectDestination(data, pendingInviteId).targetPath;
    const returnTo = Option.filter(returnPath, () => destination === "/");

    await goto(Option.getOrElse(returnTo, () => resolve(destination)));
  };

  const complete = async ({
    method,
    inviteId: requestedInviteId,
    continueTo,
    connectInvite,
  }: SignInCompletionInput) => {
    const { data: session, error } = await auth.getSession({ query: { disableCookieCache: true } });

    if (error || !(session?.session && session.user)) {
      analytics.capture("sign_in_session_failed", {
        method,
        reason: error ? "session_error" : "missing_session",
      });
      toast.error(SESSION_FAILED_COPY[method]);
      await goto(resolve("/auth"));
      return;
    }

    const inviteId = requestedInviteId || localStorage.getItem(PENDING_INVITE_ID_STORAGE_KEY);
    const accepted = inviteId ? await acceptInvite(inviteId) : Option.none();

    Option.match(
      Option.flatMap(accepted, ({ landingPath }) => Option.fromNullable(landingPath)),
      {
        onNone: () => sessionStorage.removeItem(ONBOARDING_FINISH_PATH_STORAGE_KEY),
        onSome: (landingPath) =>
          sessionStorage.setItem(ONBOARDING_FINISH_PATH_STORAGE_KEY, landingPath),
      },
    );

    const leaveTo = externalContinuation(continueTo);

    if (Option.isSome(leaveTo)) {
      await leaveAppForUrl(leaveTo.value);
      return;
    }

    await routeSignedIn({
      connectInvite,
      pendingInviteId: Option.isSome(accepted) ? undefined : (inviteId ?? undefined),
      returnPath: safeReturnPath(continueTo),
    });
  };

  return { complete };
};
