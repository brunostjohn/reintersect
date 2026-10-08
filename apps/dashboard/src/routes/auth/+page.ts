import type { PageLoad } from "./$types";
import { rememberInviteCode } from "$lib/components/auth/inviteCode";

export const load: PageLoad = ({ url }) => {
  rememberInviteCode(url);

  return { email: url.searchParams.get("email") ?? undefined };
};
