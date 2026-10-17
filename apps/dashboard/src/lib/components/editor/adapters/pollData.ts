import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import {
  fromZeroQuery,
  setPollActionsAdapter,
  setPollDataAdapter,
} from "@reintersect/tiptap-svelte/adapters";
import { mutators, queries } from "@reintersect/zero";
import { useZero, useZeroQuery } from "@reintersect/zero-svelte";
import { useIsMutating } from "@tanstack/svelte-query";
import { Schema } from "effect";
import { useZeroMutation } from "$lib/components/zero";
import { wrapApollo } from "$lib/utils";

const POLL_MUTATOR_NAMES: ReadonlySet<string> = new Set([
  mutators.poll.setResponse.mutatorName,
  mutators.poll.setDeadline.mutatorName,
  mutators.poll.close.mutatorName,
  mutators.poll.reopen.mutatorName,
]);

const isPollInvocation = Schema.is(
  Schema.Struct({
    mutatorName: Schema.String,
    args: Schema.Struct({ pollId: Schema.String }),
  }),
);

export const provideZeroPollData = () => {
  const z = useZero();

  setPollDataAdapter({
    get selfMemberId() {
      return z.context?.memberId;
    },
    usePoll: (args) =>
      fromZeroQuery(
        useZeroQuery(() => queries.polls.byId({ pollId: args().pollId })),
        {
          transformData: (poll) => ({
            question: poll.question,
            options: poll.options.map((option) => ({ id: option.id, label: option.label })),
            allowMultiple: poll.allowMultiple,
            closesAt: poll.closesAt,
            closedAt: poll.closedAt,
            firstVotedAt: poll.firstVotedAt,
            createdByMemberId: poll.createdByMemberId,
            votes: poll.votes.map((vote) => ({
              memberId: vote.memberId,
              optionId: vote.optionId,
              name: userDisplayName(vote.member?.user, "") || undefined,
              imageUrl: wrapApollo(vote.member?.user?.image),
            })),
          }),
        },
      ),
  });

  setPollActionsAdapter({
    usePollActions: (pollId, options) => {
      const response = useZeroMutation(() => ({
        mutator: mutators.poll.setResponse,
        settlement: "authoritative",
        errorMessage: m.editor_poll_failed(),
        onMutate: options.onResponseStart,
        onError: options.onResponseFailure,
      }));
      const setDeadline = useZeroMutation(() => ({
        mutator: mutators.poll.setDeadline,
        settlement: "authoritative",
        errorMessage: m.editor_poll_failed(),
        onSuccess: options.onDeadlineSaved,
      }));
      const close = useZeroMutation(() => ({
        mutator: mutators.poll.close,
        settlement: "authoritative",
        errorMessage: m.editor_poll_failed(),
      }));
      const reopen = useZeroMutation(() => ({
        mutator: mutators.poll.reopen,
        settlement: "authoritative",
        errorMessage: m.editor_poll_failed(),
      }));
      const pendingMutations = useIsMutating({
        status: "pending",
        predicate: ({ state: { variables } }) =>
          isPollInvocation(variables) &&
          variables.args.pollId === pollId() &&
          POLL_MUTATOR_NAMES.has(variables.mutatorName),
      });

      return {
        get pending() {
          return pendingMutations.current > 0;
        },
        respond: (optionIds) => void response.mutate({ pollId: pollId(), optionIds }),
        setDeadline: (closesAt) => void setDeadline.mutate({ pollId: pollId(), closesAt }),
        close: () => void close.mutate({ pollId: pollId() }),
        reopen: (closesAt) => void reopen.mutate({ pollId: pollId(), closesAt }),
      };
    },
  });
};
