import type { ConversionMethod } from "./types";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { CONNECT_INVITE_PARAM } from "$lib/analytics/bearerUrls";
import { startGoogleSignIn } from "$lib/components/auth/startGoogleSignIn";

interface ContinueConversionOptions {
  readonly inviteToken: string;
  readonly method: ConversionMethod;
}

export const continueConversion = async ({ inviteToken, method }: ContinueConversionOptions) => {
  if (method === "google" && (await startGoogleSignIn({ connectInvite: inviteToken }))) return;

  await goto(`${resolve("/auth")}?${new URLSearchParams({ [CONNECT_INVITE_PARAM]: inviteToken })}`);
};
