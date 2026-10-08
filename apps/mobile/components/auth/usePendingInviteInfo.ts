import { useQuery } from "@tanstack/react-query";
import { Effect } from "effect";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";
import { usePendingInviteId } from "@/lib/pendingInvite";

const readInviteInfo = Effect.fnUntraced(function* (id: string) {
  const client = yield* APIClient;
  return yield* client.Invite.getInviteInfo({ path: { id } });
});

export const usePendingInviteInfo = () => {
  const inviteId = usePendingInviteId();

  return useQuery(
    eq.queryOptions({
      enabled: inviteId !== null,
      queryKey: ["inviteInfo", inviteId],
      queryFn: () => readInviteInfo(inviteId ?? ""),
      retry: false,
    }),
  );
};
