<script module lang="ts">
  import { getContext } from "svelte";

  export interface AuthContext {
    memberId: string;
    orgId: string;
    userId: string;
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

  type TAuthClient = typeof auth;
  type SessionData = TAuthClient["$Infer"]["Session"] & { member?: Member };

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
  });

  setContext(AUTH_CTX_KEY, authContext);

  const store_queryResult = createQuery<SessionData>({
    queryKey: ["authContext"],
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: 30 * 1000,
    refetchInterval: 30 * 1000,
    queryFn: async () => {
      const session = await auth.getSession({
        fetchOptions: { throw: true },
      });

      try {
        const member = (await auth.organization.getActiveMember({
          fetchOptions: { throw: true },
        })) as unknown as Member;

        return { ...session, member } as SessionData;
      } catch {
        return session;
      }
    },
  });

  const queryResult = fromStore(store_queryResult);

  $inspect(authContext);

  const assertMember = () => !!queryResult.current.data?.member?.id;
  const assertOrganization = () => !!queryResult.current.data?.session?.activeOrganizationId;
  const assertUser = () => !!queryResult.current.data?.user?.id;

  const assignAuthContext = () => {
    // @ts-expect-error - this is fine
    authContext.memberId = queryResult.current.data?.member?.id;
    // @ts-expect-error - this is fine
    authContext.orgId = queryResult.current.data?.session?.activeOrganizationId;
    // @ts-expect-error - this is fine
    authContext.userId = queryResult.current.data?.user?.id;
  };

  watch.pre(
    [
      () => queryResult.current.data?.member?.id,
      () => queryResult.current.data?.session?.activeOrganizationId,
      () => queryResult.current.data?.user?.id,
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
