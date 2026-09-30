export interface ScopedLimitFixture {
  family: string;
  label: string;
  usedPercent?: number | null;
  resetsAt?: number | null;
  limitedUntil?: number | null;
}

export interface ConnectedProviderFixture {
  id?: string;
  provider: string;
  accountEmail?: string | null;
  refreshFailedAt?: number | null;
  createdAt?: number | null;
  planType?: string | null;
  sessionUsedPercent?: number | null;
  sessionResetsAt?: number | null;
  weeklyUsedPercent?: number | null;
  weeklyResetsAt?: number | null;
  usingExtraUsage?: boolean;
  usageObservedAt?: number | null;
  limitedUntil?: number | null;
  accountKind?: "Personal" | "Organization" | null;
  organizationName?: string | null;
  planName?: string | null;
  scopedLimits?: ScopedLimitFixture[];
}

export const connectedProviders = $state<{
  current: ConnectedProviderFixture[];
  loading: boolean;
  complete: boolean;
  notFound: boolean;
  incompleteWithData: boolean;
  error: unknown;
  refetch: () => void;
}>({
  current: [],
  loading: false,
  complete: true,
  notFound: false,
  incompleteWithData: false,
  error: undefined,
  refetch: () => {},
});

export const setConnectedProviders = (providers: ConnectedProviderFixture[]) => {
  connectedProviders.current = providers;
};

export const resetConnectedProviders = (overrides: Partial<typeof connectedProviders> = {}) => {
  connectedProviders.current = overrides.current ?? [];
  connectedProviders.loading = overrides.loading ?? false;
  connectedProviders.complete = overrides.complete ?? !overrides.loading;
  connectedProviders.notFound = overrides.notFound ?? false;
  connectedProviders.incompleteWithData = overrides.incompleteWithData ?? false;
  connectedProviders.error = overrides.error;
  connectedProviders.refetch = overrides.refetch ?? (() => {});
};
