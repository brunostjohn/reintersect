const ABSOLUTE_URL = /^(?:[a-z][a-z\d+.-]*:|\/\/)/iu;

const TRAILING_SLASHES = /\/+$/u;

const LEADING_SLASHES = /^\/+/u;

export const resolveBackendUrl = (backendUrl: string, url: string) =>
  ABSOLUTE_URL.test(url)
    ? url
    : `${backendUrl.replace(TRAILING_SLASHES, "")}/${url.replace(LEADING_SLASHES, "")}`;

export const resolveNullableBackendUrl = (backendUrl: string, url: string | null) =>
  url === null ? null : resolveBackendUrl(backendUrl, url);
