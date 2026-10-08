import { INVITE_CODE_PARAM } from "$lib/analytics/bearerUrls";

export const INVITE_CODE_STORAGE_KEY = "reintersect::inviteCode";

export const rememberInviteCode = (url: URL) => {
  const code = url.searchParams.get(INVITE_CODE_PARAM)?.trim();

  if (!code) return;

  try {
    localStorage.setItem(INVITE_CODE_STORAGE_KEY, code);
  } catch {
    return;
  }
};

export const storedInviteCode = () => {
  try {
    return localStorage.getItem(INVITE_CODE_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
};

export const forgetInviteCode = () => {
  try {
    localStorage.removeItem(INVITE_CODE_STORAGE_KEY);
  } catch {
    return;
  }
};
