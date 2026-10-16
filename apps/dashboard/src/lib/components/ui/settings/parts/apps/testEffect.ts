export const effectModuleMock = () => ({
  AppsRPCClient: {},
  eq: {
    queryOptions: <T>(options: T) => options,
    infiniteQueryOptions: <T>(options: T) => options,
    mutationOptions: <T>(options: T) => options,
  },
});
