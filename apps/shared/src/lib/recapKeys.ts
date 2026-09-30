export const recapQueryKey = (token: string) => ["recap", token] as const;

export const recapChromeQueryKey = (token: string) => [...recapQueryKey(token), "chrome"] as const;
