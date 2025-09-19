<script module lang="ts">
  import { getContext } from "svelte";

  export interface AuthContext {
    memberId: string;
    orgId: string;
    userId: string;
    novuHash: string | undefined;
    featurebaseHash: string | undefined;
    featurebaseToken: string | undefined;
    intercomHash: string | undefined;
    intercomToken: string | undefined;
  }

  export const AUTH_CTX_KEY = "authContext";

  export const useAuthContext = () => getContext<AuthContext>(AUTH_CTX_KEY);
</script>

<script lang="ts">
  import { onMount, setContext, type Snippet } from "svelte";
  import { fromStore } from "svelte/store";
  import { createQuery } from "@tanstack/svelte-query";
  import { auth } from "$lib/authClient";
  import type { Member } from "@reintersect/database";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { watch } from "runed";
  import { dev } from "$app/environment";
  import { edenRaw } from "$lib/backendClient";
  import { captureException } from "@sentry/sveltekit";

  type TAuthClient = typeof auth;
  type SessionData = TAuthClient["$Infer"]["Session"] & { member?: Member } & {
    novuHash?: string;
    featurebaseHash?: string;
    featurebaseToken?: string;
    intercomHash?: string;
    intercomToken?: string;
  };

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const authContext = $state<AuthContext>({
    // @ts-expect-error - this is fine
    memberId: undefined,
    // @ts-expect-error - this is fine
    orgId: undefined,
    // @ts-expect-error - this is fine
    userId: undefined,
    novuHash: undefined,
    featurebaseHash: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
  });

  setContext(AUTH_CTX_KEY, authContext);

  const store_queryResult = createQuery<SessionData>({
    queryKey: ["authContext"],
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: true,
    refetchIntervalInBackground: true,
    refetchInterval: 30 * 1000,
    queryFn: async () => {
      const session = await auth.getSession({
        fetchOptions: { throw: true },
      });

      try {
        const member = (await auth.organization.getActiveMember({
          fetchOptions: { throw: true },
        })) as unknown as Member;

        const hashes = {
          novuHash: undefined,
          featurebaseHash: undefined,
          featurebaseToken: undefined,
          intercomHash: undefined,
          intercomToken: undefined,
        } as Partial<AuthContext>;

        const [
          { data: novuData, error: novuError },
          { data: featurebaseData, error: featurebaseError },
          { data: intercomData, error: intercomError },
        ] = await Promise.all([
          edenRaw.member.novu.get(),
          edenRaw.member.featurebase.get(),
          edenRaw.member.intercom.get(),
        ]);

        if (novuData) {
          hashes.novuHash = novuData.hash;
        }

        if (featurebaseData) {
          hashes.featurebaseHash = featurebaseData.userHash;
          hashes.featurebaseToken = featurebaseData.token;
        }

        if (intercomData) {
          hashes.intercomHash = intercomData.hash;
          hashes.intercomToken = intercomData.token;
        }

        const errors = [novuError, featurebaseError, intercomError].filter(Boolean);

        if (errors.length > 0) {
          errors.forEach((error) => {
            if (dev) console.error(error);

            captureException(new Error("Failed to get hashes", { cause: error }));
          });
        }

        return { ...session, member, ...hashes } as SessionData;
      } catch {
        return session;
      }
    },
  });

  const queryResult = fromStore(store_queryResult);

  $inspect(authContext);

  const assertMember = () => !!queryResult.current.data?.member?.id;
  // @ts-expect-error - this exists
  const assertOrganization = () => !!queryResult.current.data?.session?.activeOrganizationId;
  const assertUser = () => !!queryResult.current.data?.user?.id;

  const assignAuthContext = () => {
    // @ts-expect-error - this is fine
    authContext.memberId = queryResult.current.data?.member?.id;
    // @ts-expect-error - this is fine
    authContext.orgId = queryResult.current.data?.session?.activeOrganizationId;
    // @ts-expect-error - this is fine
    authContext.userId = queryResult.current.data?.user?.id;
    authContext.novuHash = queryResult.current.data?.novuHash;
    authContext.featurebaseHash = queryResult.current.data?.featurebaseHash;
    authContext.featurebaseToken = queryResult.current.data?.featurebaseToken;
    authContext.intercomHash = queryResult.current.data?.intercomHash;
    authContext.intercomToken = queryResult.current.data?.intercomToken;
  };

  watch.pre(
    [
      () => queryResult.current.data?.member?.id,
      // @ts-expect-error - this exists
      () => queryResult.current.data?.session?.activeOrganizationId,
      () => queryResult.current.data?.user?.id,
      () => queryResult.current.data?.novuHash,
      () => queryResult.current.data?.featurebaseHash,
      () => queryResult.current.data?.featurebaseToken,
      () => queryResult.current.data?.intercomHash,
      () => queryResult.current.data?.intercomToken,
    ],
    assignAuthContext
  );

  const handleInit = () => {
    if (!assertUser()) {
      if (dev) console.warn("No user found, redirecting to auth");
      goto(resolve("/auth"));
      return;
    }

    if (!assertMember()) {
      if (dev) console.warn("No member found, redirecting to pick org");
      goto(resolve("/auth/pick-org"));
      return;
    }

    if (!assertOrganization()) {
      if (dev) console.warn("No organization found, redirecting to pick org");
      goto(resolve("/auth/pick-org"));
      return;
    }
  };

  onMount(() => {
    queryResult.current.refetch().then(() => {
      assignAuthContext();
      handleInit();
    });
  });
</script>

{#if authContext.memberId && authContext.orgId && authContext.userId}
  {@render children()}
{/if}
