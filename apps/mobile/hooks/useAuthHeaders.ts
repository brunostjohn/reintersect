import { useMemo } from "react";
import { auth } from "@/lib/auth";

export const useAuthHeaders = () => {
  const { data: sessionData, isPending: isSessionPending } = auth.useSession();
  const { data: memberData, isPending: isMemberPending } = auth.useActiveMember();

  // biome-ignore lint/correctness/useExhaustiveDependencies: we force a re-read when the session changes, since getCookie is not reactive
  return useMemo(
    () => ({ Cookie: auth.getCookie() }),
    [sessionData, memberData, isSessionPending, isMemberPending],
  );
};
