interface AppConversationSource {
  readonly appStreamId: string | null;
  readonly promotedAt: number | null;
}

interface SubscriptionSource {
  readonly subscriptions?: { readonly subscribed: boolean } | undefined;
}

interface RevocationSource {
  readonly revokedAt?: number | null;
}

export const isUnpromotedAppConversation = ({ appStreamId, promotedAt }: AppConversationSource) =>
  appStreamId !== null && promotedAt === null;

export const isSubscribed = ({ subscriptions }: SubscriptionSource) =>
  subscriptions?.subscribed ?? true;

export const isRevoked = ({ revokedAt }: RevocationSource) => revokedAt != null;
