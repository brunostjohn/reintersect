import type { PageLoad } from "./$types";

export const load: PageLoad = ({ params: { token }, url }) => ({
  shareToken: token,
  inviteToken: url.searchParams.get("invite") ?? undefined,
});
