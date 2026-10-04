import type { JoinInviteParties } from "./types";
import { resolveNullableBackendUrl } from "#backendUrl.ts";

export const resolveInviterAvatar = <TParties extends Pick<JoinInviteParties, "invitedBy">>(
  parties: TParties,
  backendUrl: string,
) => ({
  ...parties,
  invitedBy: parties.invitedBy && {
    ...parties.invitedBy,
    avatarUrl: resolveNullableBackendUrl(backendUrl, parties.invitedBy.avatarUrl),
  },
});
