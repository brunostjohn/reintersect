import type { PushCapability } from "$lib/push";
import type {
  FailedPushOperation,
  PushOperation,
  PushSubscriptionSnapshot,
} from "$lib/pushNotifications/types";
import { m } from "@reintersect/copy/messages";
import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useIsDesktop } from "$lib/hooks";
import {
  getBrowserPushState,
  isPushSupported,
  registerWebPushSubscription,
  subscribeToPush,
  toWebPushSubscriptionInput,
  unregisterWebPushEndpoint,
  unsubscribePushSubscription,
} from "$lib/push";

const pushSubscriptionQueryKey = (userId: string) => ["webPushSubscription", userId] as const;
const toErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : m.notifications_push_sync_failed();
const browserPermission = () =>
  typeof Notification === "undefined" ? "default" : Notification.permission;

export class PushNotificationsStore {
  readonly #userId: string;
  readonly #isDesktop: boolean;
  readonly #capability: PushCapability;
  readonly #permission: NotificationPermission;
  readonly #subscription: PushSubscriptionSnapshot | undefined;
  readonly #operation: PushOperation;
  readonly #failedOperation: FailedPushOperation | undefined;
  readonly #error: string | undefined;
  readonly #hasCheckedPermission: boolean;
  readonly #isPending: boolean;
  readonly #isSubscribed: boolean;
  readonly #enableMutation;
  readonly #disableMutation;
  readonly #reconciliationQuery;

  constructor() {
    const isDesktop = useIsDesktop();
    const queryClient = useQueryClient();
    const auth = useAuthContext();

    this.#userId = $derived(auth.userId);
    this.#isDesktop = $derived(isDesktop.current);
    this.#capability = $derived.by(() => {
      if (!this.#userId) return "checking";
      return this.#isDesktop || !isPushSupported() ? "unsupported" : "supported";
    });

    this.#enableMutation = createMutation(() => ({
      mutationKey: ["enableWebPushSubscription", this.#userId],
      mutationFn: async (_userId: string) => {
        const subscription = await subscribeToPush();
        const input = toWebPushSubscriptionInput(subscription);
        await registerWebPushSubscription(input);
        return {
          permission: Notification.permission,
          subscription: {
            endpoint: input.endpoint,
            expirationTime: input.expirationTime,
          },
          serverSynced: true,
        };
      },
      onMutate: async (userId) => {
        await queryClient.cancelQueries({
          queryKey: pushSubscriptionQueryKey(userId),
          exact: true,
        });
      },
      onSuccess: (snapshot, userId) => {
        queryClient.setQueryData(pushSubscriptionQueryKey(userId), snapshot);
      },
    }));
    this.#disableMutation = createMutation(() => ({
      mutationKey: ["disableWebPushSubscription", this.#userId],
      mutationFn: async (_userId: string) => {
        const browserState = await getBrowserPushState();
        const { subscription } = browserState;
        if (!subscription) {
          return {
            permission: browserState.permission,
            subscription: undefined,
            serverSynced: false,
          };
        }
        try {
          await unregisterWebPushEndpoint(subscription.endpoint);
        } finally {
          // Drop the browser subscription even when the unregister RPC
          // fails: the surviving server row then dead-ends on this endpoint
          // and is pruned on the next 404/410 instead of still pushing
          // here. If unsubscribe() itself also fails, both stay live and
          // the mutation surfaces that error.
          await unsubscribePushSubscription(subscription);
        }
        return {
          permission: Notification.permission,
          subscription: undefined,
          serverSynced: false,
        };
      },
      onMutate: async (userId) => {
        await queryClient.cancelQueries({
          queryKey: pushSubscriptionQueryKey(userId),
          exact: true,
        });
      },
      onSuccess: (snapshot, userId) => {
        queryClient.setQueryData(pushSubscriptionQueryKey(userId), snapshot);
      },
    }));
    this.#reconciliationQuery = createQuery(() => ({
      queryKey: pushSubscriptionQueryKey(this.#userId),
      enabled:
        !!this.#userId &&
        this.#capability === "supported" &&
        !(this.#enableMutation.isPending && this.#isCurrentUser(this.#enableMutation)) &&
        !(this.#disableMutation.isPending && this.#isCurrentUser(this.#disableMutation)),
      gcTime: 0,
      staleTime: Number.POSITIVE_INFINITY,
      refetchOnMount: "always",
      retry: false,
      queryFn: async ({ signal }) => {
        const browserState = await getBrowserPushState();
        signal.throwIfAborted();
        if (!browserState.subscription) {
          return {
            permission: browserState.permission,
            subscription: undefined,
            serverSynced: false,
          };
        }
        const input = toWebPushSubscriptionInput(browserState.subscription);
        await registerWebPushSubscription(input, signal);
        return {
          permission: browserState.permission,
          subscription: {
            endpoint: input.endpoint,
            expirationTime: input.expirationTime,
          },
          serverSynced: true,
        };
      },
    }));

    $effect(() => {
      const userId = this.#userId;
      if (!userId) return;

      void queryClient.invalidateQueries({
        queryKey: pushSubscriptionQueryKey(userId),
        exact: true,
      });
    });

    this.#operation = $derived.by(() => {
      if (this.#enableMutation.isPending && this.#isCurrentUser(this.#enableMutation)) {
        return "enabling";
      }
      if (this.#disableMutation.isPending && this.#isCurrentUser(this.#disableMutation)) {
        return "disabling";
      }
      return this.#reconciliationQuery.isFetching ? "reconciling" : "idle";
    });
    this.#failedOperation = $derived.by(() => {
      if (this.#enableMutation.isError && this.#isCurrentUser(this.#enableMutation)) {
        return "enabling";
      }
      if (this.#disableMutation.isError && this.#isCurrentUser(this.#disableMutation)) {
        return "disabling";
      }
      return this.#reconciliationQuery.isError ? "reconciling" : undefined;
    });
    this.#permission = $derived.by(() => {
      if (this.#enableMutation.isError && this.#isCurrentUser(this.#enableMutation)) {
        return browserPermission();
      }

      return this.#reconciliationQuery.data?.permission ?? browserPermission();
    });
    this.#subscription = $derived(this.#reconciliationQuery.data?.subscription);
    this.#error = $derived.by(() => {
      if (this.#failedOperation === "enabling") return toErrorMessage(this.#enableMutation.error);
      if (this.#failedOperation === "disabling") return toErrorMessage(this.#disableMutation.error);
      if (this.#failedOperation === "reconciling") {
        return toErrorMessage(this.#reconciliationQuery.error);
      }
      return undefined;
    });
    this.#hasCheckedPermission = $derived(
      (this.#reconciliationQuery.isSuccess && this.#reconciliationQuery.isFetchedAfterMount) ||
        (this.#enableMutation.isError && this.#isCurrentUser(this.#enableMutation)),
    );
    this.#isPending = $derived(this.#operation !== "idle");
    this.#isSubscribed = $derived(
      this.#reconciliationQuery.isSuccess &&
        (this.#reconciliationQuery.isFetchedAfterMount ||
          (this.#enableMutation.isSuccess && this.#isCurrentUser(this.#enableMutation))) &&
        this.#reconciliationQuery.data.serverSynced &&
        !!this.#subscription &&
        !this.#failedOperation &&
        this.#operation !== "disabling",
    );
  }

  #isCurrentUser(mutation: { readonly variables: string | undefined }) {
    return mutation.variables === this.#userId;
  }

  get userId() {
    return this.#userId;
  }

  get isDesktop() {
    return this.#isDesktop;
  }

  get capability() {
    return this.#capability;
  }

  get permission() {
    return this.#permission;
  }

  get subscription() {
    return this.#subscription;
  }

  get operation() {
    return this.#operation;
  }

  get error() {
    return this.#error;
  }

  get hasCheckedPermission() {
    return this.#hasCheckedPermission;
  }

  get isPending() {
    return this.#isPending;
  }

  get isSubscribed() {
    return this.#isSubscribed;
  }

  reconcile() {
    if (!this.#userId || this.#capability !== "supported") return;
    void this.#reconciliationQuery.refetch();
  }
  enable() {
    if (!this.#userId || this.#capability !== "supported") return;
    this.#enableMutation.mutate(this.#userId);
  }
  async unregisterCurrentDevice() {
    if (!this.#userId || this.#capability !== "supported") return;
    await this.#disableMutation.mutateAsync(this.#userId);
  }
  disable() {
    if (!this.#userId || this.#capability !== "supported") return;
    this.#disableMutation.mutate(this.#userId);
  }
  retry() {
    switch (this.#failedOperation) {
      case "disabling":
        this.disable();
        return;
      case "enabling":
        this.enable();
        return;
      default:
        this.reconcile();
    }
  }
}
