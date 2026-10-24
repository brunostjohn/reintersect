import type { AuthorKind, ChatMessage, SettledOutput } from "#contract/index";
import type { AgreedProposal, TimedReaction } from "./types.ts";
import { Array, HashMap, HashSet, Option, Order, pipe } from "effect";
import { COMMITTING_PROPOSAL_KINDS } from "#contract/index";
import { AGENT_ACTOR_ID, UNKNOWN_ACTOR_ID } from "./acted.ts";
import { thumbsFrom } from "./agreed.ts";

export const REACTION_ACCEPTANCE = true;

const NOT_PEOPLE: ReadonlyArray<AuthorKind> = ["agent", "app"];

const NOT_PEOPLE_IDS: ReadonlyArray<string> = [AGENT_ACTOR_ID, UNKNOWN_ACTOR_ID];

interface Positioned {
  readonly message: ChatMessage;
  readonly index: number;
}

const inOrder = Order.mapInput(Order.number, ({ index }: Positioned) => index);

export interface AgreedProposalsOptions {
  readonly output: SettledOutput;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly reactions?: ReadonlyArray<TimedReaction>;
  readonly reactionAcceptance?: boolean;
}

const atMsOf = ({ createdAt }: ChatMessage) => Date.parse(createdAt);

export const agreedProposals = ({
  output,
  messages,
  reactions = [],
  reactionAcceptance = REACTION_ACCEPTANCE,
}: AgreedProposalsOptions) => {
  const positions = HashMap.fromIterable(
    Array.map(messages, (message, index): readonly [string, Positioned] => [
      message.id,
      { message, index },
    ]),
  );
  const machines = HashSet.fromIterable([
    ...NOT_PEOPLE_IDS,
    ...Array.filterMap(messages, ({ authorId, authorKind }) =>
      Option.liftPredicate(authorId, () => Array.contains(NOT_PEOPLE, authorKind)),
    ),
  ]);
  const reactedAtMs = (proposed: ChatMessage, actorIds: ReadonlyArray<string>) =>
    pipe(
      Array.filter(
        reactions,
        ({ messageId, actorId }) => messageId === proposed.id && Array.contains(actorIds, actorId),
      ),
      Array.map(({ atMs }) => atMs),
      Array.match({
        onEmpty: () => atMsOf(proposed),
        onNonEmpty: (times) => Math.max(...times),
      }),
    );
  const isPerson = (personId: string) => !HashSet.has(machines, personId);
  const after = (index: number, ids: ReadonlyArray<string>) =>
    pipe(
      Array.filterMap(Array.dedupe(ids), (id) => HashMap.get(positions, id)),
      Array.filter((later) => later.index > index),
      Array.sort(inOrder),
    );

  const agreed = Array.filterMap(output.proposals, (proposal) =>
    Option.flatMap(
      Option.filter(
        HashMap.get(positions, proposal.proposalId),
        () => proposal.commits && Array.contains(COMMITTING_PROPOSAL_KINDS, proposal.kind),
      ),
      ({ message: proposed, index }) => {
        const acceptances = Array.filter(
          after(index, proposal.acceptanceIds),
          ({ message }) => message.authorId !== proposed.authorId && isPerson(message.authorId),
        );
        const reactors = Array.filter(thumbsFrom(proposed), isPerson);
        const counted = reactionAcceptance ? reactors : [];
        const reachedAtMs = Math.max(
          ...Array.map(acceptances, ({ message }) => atMsOf(message)),
          ...(Array.isNonEmptyReadonlyArray(counted) ? [reactedAtMs(proposed, counted)] : []),
        );
        const objected = Array.some(
          after(index, proposal.objectionIds),
          ({ message }) => atMsOf(message) > reachedAtMs,
        );
        const supporters = Array.dedupe([
          ...Array.map(acceptances, ({ message }) => message.authorId),
          ...counted,
        ]);

        if (objected || !Array.isNonEmptyReadonlyArray(supporters)) return Option.none();

        return Option.some({
          index,
          agreed: {
            proposal,
            reachedAtMs,
            candidate: {
              proposalId: proposed.id,
              proposerId: proposed.authorId,
              implied: false,
              supporters,
              evidenceMessageIds: Array.prepend(
                Array.map(acceptances, ({ message }) => message.id),
                proposed.id,
              ),
              reactionSupporters: reactors,
              disputed: false,
            },
          } satisfies AgreedProposal,
        });
      },
    ),
  );

  return pipe(
    agreed,
    Array.sort(Order.mapInput(Order.number, ({ index }: { readonly index: number }) => index)),
    Array.map((entry) => entry.agreed),
  );
};
