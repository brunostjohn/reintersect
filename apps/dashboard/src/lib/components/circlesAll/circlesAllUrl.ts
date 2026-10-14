export const CIRCLES_EXTERNAL_PARAM = "external";
export const EXTERNAL_CIRCLES_SEARCH = `?${CIRCLES_EXTERNAL_PARAM}=true`;

export const externalFilterFrom = (params: URLSearchParams) =>
  params.get(CIRCLES_EXTERNAL_PARAM) === "true";

export const withExternalFilter = (url: URL, external: boolean) => {
  const next = new URL(url);

  if (external) next.searchParams.set(CIRCLES_EXTERNAL_PARAM, "true");
  else next.searchParams.delete(CIRCLES_EXTERNAL_PARAM);
  next.hash = "";

  return next;
};

export const CIRCLES_QUERY_PARAM = "q";

export const searchQueryFrom = (params: URLSearchParams) => params.get(CIRCLES_QUERY_PARAM) ?? "";

export const withSearchQuery = (url: URL, query: string) => {
  const next = new URL(url);

  if (query.trim().length === 0) next.searchParams.delete(CIRCLES_QUERY_PARAM);
  else next.searchParams.set(CIRCLES_QUERY_PARAM, query);
  next.hash = "";

  return next;
};
