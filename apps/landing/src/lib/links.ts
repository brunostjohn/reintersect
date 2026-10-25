export const APP_ORIGIN = "https://app.reintersect.com";

export const SIGN_IN_HREF = `${APP_ORIGIN}/auth`;

export const TALK_HREF = "https://cal.com/fabia-reintersect/30min";

export const DEVELOPERS_HREF = "https://developers.reintersect.com";

export const TOOLKIT_LOGO_ORIGIN = "https://api.reintersect.com/toolkit-logo";

export const TOOLKIT_LOGO_PATH = "/integrations/logo";

const INVITE_CODE_PARAM = "code";

const INVITE_CODE_ALIAS = "ref";

const ATTRIBUTION_PREFIX = "utm_";

export const signupHref = (search: URLSearchParams) => {
  const url = new URL(SIGN_IN_HREF);
  const code = [search.get(INVITE_CODE_PARAM), search.get(INVITE_CODE_ALIAS)]
    .map((value) => value?.trim())
    .find(Boolean);
  const attribution = Array.from(search).filter(
    ([key, value]) => key.startsWith(ATTRIBUTION_PREFIX) && value.trim() !== "",
  );

  if (code) url.searchParams.set(INVITE_CODE_PARAM, code);
  attribution.forEach(([key, value]) => {
    url.searchParams.set(key, value);
  });

  return url.href;
};
