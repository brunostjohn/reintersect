import type { Query } from "@tanstack/query-core";
import {
  createMutation,
  type QueryOptions,
  createQuery,
  useQueryClient,
} from "@tanstack/svelte-query";
import { get } from "svelte/store";
import { auth } from "$lib/authClient";

export function useSession<TAuthClient extends Omit<typeof auth, "signUp">>(
  options?: Omit<QueryOptions<TAuthClient["$Infer"]["Session"]>, "queryKey" | "queryFn">
) {
  const queryClient = useQueryClient();

  type User = TAuthClient["$Infer"]["Session"]["user"];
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
      const member = (await auth.organization.getActiveMember({
        fetchOptions: { throw: true },
      })) as unknown as Member;

      return { ...session, member } as SessionData;
    },
  });

  const userMutation = createMutation({
    mutationFn: async (variables: UpdateUser) =>
      await auth.updateUser({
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
        queryClient.setQueryData(queryKey, () => {
          return {
            ...previousSessionData,
            user: {
              ...previousSessionData?.user,
              ...variables,
            },
          };
        });
      }

      // Return a context object with the snapshotted value
      return { previousSessionData };
    },
    // If the mutation fails,
    // use the context returned from onMutate to roll back
    onError: (error, variables, context) => {
      if (error) {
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
  $effect(() => {
    const { data, refetch } = get(queryResult);

    refetchEnabled = !!data;

    if (!data) return;

    const expiresAt = new Date(data.session.expiresAt).getTime();
    const now = new Date().getTime();
    const timeUntilExpiry = expiresAt - now;

    const timeout = setTimeout(() => {
      refetch();
    }, timeUntilExpiry);

    return () => clearTimeout(timeout);
  });

  const isSessionExpired = () => {
    const { data } = get(queryResult);

    if (!data) return true;

    const expiresAt = new Date(data.session.expiresAt).getTime();
    const now = Date.now();

    return expiresAt < now;
  };

  return {
    ...queryResult,
    get data() {
      return isSessionExpired() ? undefined : get(queryResult).data;
    },
    get session() {
      return isSessionExpired() ? undefined : get(queryResult).data?.session;
    },
    get user() {
      return isSessionExpired() ? undefined : get(queryResult).data?.user;
    },
    get member() {
      return isSessionExpired() ? undefined : get(queryResult).data?.member;
    },
    mutate: (variables: UpdateUser) => get(userMutation).mutate(variables),
    mutateAsync: (variables: UpdateUser) => get(userMutation).mutateAsync(variables),
    get mutateError() {
      return get(userMutation).error;
    },
    updateUser,
    get updateError() {
      return get(userMutation).error;
    },
  };
}
