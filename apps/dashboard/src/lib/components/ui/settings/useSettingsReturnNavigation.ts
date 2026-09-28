import { afterNavigate, replaceState } from "$app/navigation";
import { page } from "$app/state";

const STORAGE_KEY = "reintersect::settingsReturnTo";

const isSettings = (url: URL) =>
  url.pathname === "/settings" || url.pathname.startsWith("/settings/");

const relativeUrl = (url: URL) => `${url.pathname}${url.search}${url.hash}`;

const storedReturnTo = () => {
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};

const safeReturnTo = (candidate: string | null | undefined, current: URL) => {
  if (!(candidate && URL.canParse(candidate, current))) return undefined;

  const url = new URL(candidate, current);

  if (url.origin !== current.origin || url.pathname.startsWith("//") || isSettings(url))
    return undefined;

  return relativeUrl(url);
};

export const useSettingsReturnNavigation = () => {
  afterNavigate(({ from, to, type }) => {
    if (!to) return;

    if (!isSettings(to.url)) {
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {}

      return;
    }

    const candidate =
      from && type !== "popstate" && from.route.id?.startsWith("/(app)") && !isSettings(from.url)
        ? relativeUrl(from.url)
        : (page.state.settingsReturnMeToUrl ?? storedReturnTo());
    const returnTo = safeReturnTo(candidate, to.url);

    replaceState("", { ...page.state, settingsReturnMeToUrl: returnTo });

    try {
      if (returnTo) sessionStorage.setItem(STORAGE_KEY, returnTo);
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch {}
  });
};
