export interface ConnectedProviderFixture {
  provider: string;
  accountEmail?: string | null;
  refreshFailedAt?: number | null;
  createdAt?: number | null;
}

export const connectedProviders = $state<{
  current: ConnectedProviderFixture[];
  loading: boolean;
  notFound: boolean;
  incompleteWithData: boolean;
  error: unknown;
  refetch: () => void;
}>({
  current: [],
  loading: false,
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
  connectedProviders.notFound = overrides.notFound ?? false;
  connectedProviders.incompleteWithData = overrides.incompleteWithData ?? false;
  connectedProviders.error = overrides.error;
  connectedProviders.refetch = overrides.refetch ?? (() => {});
};
