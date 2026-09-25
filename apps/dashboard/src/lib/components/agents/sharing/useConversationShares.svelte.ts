import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { useZero } from "$lib/components/zero";
import { standardErrorHandlerFactory } from "$lib/utils";

interface ConversationSharesInputs {
  conversationId: string;
  onLeft?: () => void;
}

interface MutationOutcome {
  type: "success" | "error";
  error?: unknown;
}

export const useConversationShares = (inputs: () => ConversationSharesInputs) => {
  const z = useZero();

  const reportFailure = standardErrorHandlerFactory(m.agents_share_update_failed());

  const watchServer = (server: Promise<MutationOutcome>) => {
    server.then((result) => {
      if (result.type !== "success") reportFailure(result.error);
    });
  };

  const awaitClient = async (client: Promise<unknown>) => {
    const result = (await client) as MutationOutcome;

    if (result.type !== "success") reportFailure(result.error);

    return result;
  };

  return {
    addMember: (memberId: string) => {
      const { conversationId } = inputs();
      const { client, server } = z.mutate(
        mutators.ai.addMemberShare({ id: createId(), conversationId, memberId }),
      );

      watchServer(server);

      return awaitClient(client);
    },
    addCircle: (teamId: string) => {
      const { conversationId } = inputs();
      const { client, server } = z.mutate(
        mutators.ai.addCircleShare({ id: createId(), conversationId, teamId }),
      );

      watchServer(server);

      return awaitClient(client);
    },
    removeMember: (memberId: string) => {
      const { conversationId } = inputs();
      const { server } = z.mutate(mutators.ai.removeMemberShare({ conversationId, memberId }));

      watchServer(server);
    },
    removeCircle: (teamId: string) => {
      const { conversationId } = inputs();
      const { server } = z.mutate(mutators.ai.removeCircleShare({ conversationId, teamId }));

      watchServer(server);
    },
    leave: async () => {
      const { conversationId, onLeft } = inputs();
      const { client, server } = z.mutate(mutators.ai.leaveSharedConversation({ conversationId }));

      watchServer(server);

      const result = (await client) as MutationOutcome;

      if (result.type !== "success") {
        reportFailure(result.error);
        return;
      }

      onLeft?.();
    },
  };
};

export type ConversationShares = ReturnType<typeof useConversationShares>;
