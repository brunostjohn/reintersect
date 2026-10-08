import { appUrl } from "#utils/appUrl";

export const inviteCodeLink = (code: string) => `${appUrl}/auth?code=${encodeURIComponent(code)}`;

export const signInLink = (email: string) => `${appUrl}/auth?email=${encodeURIComponent(email)}`;
