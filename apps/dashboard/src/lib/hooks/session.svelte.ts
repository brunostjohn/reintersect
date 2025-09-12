import {
  createMutation,
  type QueryOptions,
  createQuery,
  useQueryClient,
  type QueryObserverResult,
} from "@tanstack/svelte-query";
// eslint-disable-next-line import-x/no-duplicates
import { get } from "svelte/store";
// eslint-disable-next-line import-x/no-duplicates
import { onMount } from "svelte";
import { auth } from "$lib/authClient";
import { dev } from "$app/environment";

export function useSession<TAuthClient extends Omit<typeof auth, "signUp">>(
  options?: Omit<QueryOptions<TAuthClient["$Infer"]["Session"]>, "queryKey" | "queryFn">
) {
  const queryClient = useQueryClient();

  type User = TAuthClient["$Infer"]["Session"]["user"];
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  type Session = TAuthClient["$Infer"]["Session"]["session"];
  type Member = TAuthClient["$Infer"]["Member"] & { subtitle?: string };
  type SessionData = TAuthClient["$Infer"]["Session"] & { member?: Member };
  type UpdateUser = Partial<
    Omit<User, "id" | "createdAt" | "updatedAt" | "email" | "emailVerified" | "isAnonymous">
  >;

  let refetchEnabled = $state(false);
  const queryKey = ["session"];

  const queryResult = createQuery<SessionData>({
    refetchOnWindowFocus: refetchEnabled,
    refetchOnReconnect: refetchEnabled,
    staleTime: 30 * 1000,
    refetchInterval: 30 * 1000,
    ...options,
    queryKey,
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

  const userMutation = createMutation({
    mutationFn: async (variables: UpdateUser) =>
      auth.updateUser({
        ...variables,
        fetchOptions: { throw: true },
      }),
    onMutate: async (variables) => {
      // Cancel any outgoing refetches
      // (so they don't overwrite our optimistic update)
      await queryClient.cancelQueries({ queryKey });

      // Snapshot the previous value
      const previousSessionData = queryClient.getQueryData(queryKey) as SessionData | undefined;

      if (previousSessionData) {
        // Optimistically update to the new value
        queryClient.setQueryData(queryKey, () => ({
          ...previousSessionData,
          user: {
            ...previousSessionData?.user,
            ...variables,
          },
        }));
      }

      // Return a context object with the snapshotted value
      return { previousSessionData };
    },
    // If the mutation fails,
    // use the context returned from onMutate to roll back
    onError: (error, _variables, context) => {
      if (error && dev) {
        console.error(error);
      }

      if (!context?.previousSessionData) return;

      queryClient.setQueryData(queryKey, context.previousSessionData);
    },
    onSettled: () => get(queryResult).refetch(),
  });

  const updateUser = async (variables: UpdateUser): Promise<{ status: boolean; error?: Error }> => {
    try {
      return await get(userMutation).mutateAsync(variables);
    } catch (error) {
      return { status: false, error: error as Error };
    }
  };

  let data = $state<QueryObserverResult<SessionData> | null>(null);
  data = get(queryResult);
  onMount(() =>
    queryResult.subscribe((newData) => {
      data = newData;
    })
  );

  $effect(() => {
    if (!data) return;

    const { data: queryData, refetch } = data;

    refetchEnabled = !!data;

    if (!queryData) return;

    const expiresAt = new Date(queryData.session.expiresAt).getTime();
    const now = new Date().getTime();
    const timeUntilExpiry = expiresAt - now;

    const timeout = setTimeout(() => {
      refetch();
    }, timeUntilExpiry);

    return () => clearTimeout(timeout);
  });

  const isSessionExpired = () => {
    if (!data) return true;

    const { data: queryData } = data;

    if (!queryData) return true;

    const expiresAt = new Date(queryData.session.expiresAt).getTime();
    const now = Date.now();

    return expiresAt < now;
  };

  let mutateError = $state<Error | null>(null);
  let updateError = $state<Error | null>(null);

  onMount(() =>
    userMutation.subscribe((newData) => {
      mutateError = newData.error;
      updateError = newData.error;
    })
  );

  const user = $derived(data?.data?.user);

  return {
    ...queryResult,
    userDerived: user,
    data,
    // get data() {
    //   return isSessionExpired() ? undefined : data;
    // },
    get session() {
      return isSessionExpired() ? undefined : data?.data?.session;
    },
    get user() {
      return isSessionExpired() ? undefined : data?.data?.user;
    },
    get member() {
      return isSessionExpired() ? undefined : data?.data?.member;
    },
    mutate: (variables: UpdateUser) => get(userMutation).mutate(variables),
    mutateAsync: (variables: UpdateUser) => get(userMutation).mutateAsync(variables),
    get mutateError() {
      return mutateError;
    },
    updateUser,
    get updateError() {
      return updateError;
    },
  };
}

export type SessionStore = ReturnType<typeof useSession>;
