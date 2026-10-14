import type { StatusPhase } from "#contract/index";
import type { Gold } from "#script/index";
import type { FakeAgreed, FakePass, FakeStatus, FakeStructuringEvent } from "./types.ts";
import { Array, HashMap, HashSet, Match, Option } from "effect";
import { SMALLTALK } from "#contract/index";

export interface DraftPlacement {
  readonly messageId: string;
  readonly conversation: string;
}

export interface DraftNewConversation {
  readonly key: string;
  readonly postId: string;
  readonly titleText: string;
}

export interface DraftCardFields {
  readonly titleText?: string;
  readonly whereStands?: string;
  readonly agreedStatement?: string;
  readonly agreedMessageId?: string | null;
  readonly agreedEvidenceMessageIds?: ReadonlyArray<string>;
  readonly agreedProposalScore?: number;
}

export interface DraftCardUpdate extends DraftCardFields {
  readonly postId: string;
  readonly revision: number;
}

export interface DraftPhaseChange {
  readonly postId: string;
  readonly phase: StatusPhase;
  readonly changeId: string;
  readonly evidenceAt: number;
  readonly cause: "model";
  readonly why: string;
  readonly waitingOnMemberIds: ReadonlyArray<string>;
  readonly waitingOnRoom: boolean;
}

export interface StructuringDraft {
  readonly placements: ReadonlyArray<DraftPlacement>;
  readonly newConversations: ReadonlyArray<DraftNewConversation>;
  readonly cardUpdates: ReadonlyArray<DraftCardUpdate>;
  readonly phaseChanges: ReadonlyArray<DraftPhaseChange>;
  readonly conversations: HashMap.HashMap<string, string>;
  readonly created: HashSet.HashSet<string>;
  readonly revisions: HashMap.HashMap<string, number>;
}

export interface DraftResolver {
  readonly sent: (scriptMessageId: string) => Option.Option<string>;
  readonly filedOnSend: (scriptMessageId: string) => boolean;
  readonly person: (personId: string) => Option.Option<string>;
  readonly conversationId: (key: string) => string;
  readonly changeId: (event: FakeStatus) => string;
  readonly evidenceAt: (event: FakeStatus) => number;
  readonly agreedScore: (event: FakeAgreed) => number;
}

export interface FoldStructuringDraftOptions {
  readonly events: ReadonlyArray<FakeStructuringEvent>;
  readonly resolver: DraftResolver;
  readonly conversations: HashMap.HashMap<string, string>;
  readonly revisions: HashMap.HashMap<string, number>;
}

const placedMessage = (resolver: DraftResolver, messageId: string, pass: Option.Option<FakePass>) =>
  resolver
    .sent(messageId)
    .pipe(
      Option.filter(() => !(Option.contains(pass, "explicit") && resolver.filedOnSend(messageId))),
    );

const placementTarget = (
  draft: StructuringDraft,
  resolver: DraftResolver,
  key: Gold,
): readonly [StructuringDraft, string] => {
  if (key === SMALLTALK) return [draft, SMALLTALK];
  if (HashSet.has(draft.created, key)) return [draft, `new:${key}`];

  return Option.match(HashMap.get(draft.conversations, key), {
    onSome: (postId) => [draft, postId] as const,
    onNone: () => {
      const postId = resolver.conversationId(key);

      return [
        {
          ...draft,
          newConversations: Array.append(draft.newConversations, { key, postId, titleText: "" }),
          conversations: HashMap.set(draft.conversations, key, postId),
          created: HashSet.add(draft.created, key),
        },
        `new:${key}`,
      ] as const;
    },
  });
};

interface PlaceOptions {
  readonly resolver: DraftResolver;
  readonly messageId: string;
  readonly target: Gold;
  readonly pass: Option.Option<FakePass>;
}

const place = (draft: StructuringDraft, { resolver, messageId, target, pass }: PlaceOptions) =>
  Option.match(placedMessage(resolver, messageId, pass), {
    onNone: () => draft,
    onSome: (storedId) => {
      const [next, conversation] = placementTarget(draft, resolver, target);

      return {
        ...next,
        placements: Array.append(next.placements, { messageId: storedId, conversation }),
      };
    },
  });

const updateCard = (draft: StructuringDraft, key: string, fields: DraftCardFields) =>
  Option.match(HashMap.get(draft.conversations, key), {
    onNone: () => draft,
    onSome: (postId) => {
      const revision = Option.getOrElse(HashMap.get(draft.revisions, postId), () => 0) + 1;

      return {
        ...draft,
        revisions: HashMap.set(draft.revisions, postId, revision),
        cardUpdates: Array.append(draft.cardUpdates, { ...fields, postId, revision }),
      };
    },
  });

const addEvent =
  (resolver: DraftResolver) =>
  (draft: StructuringDraft, event: FakeStructuringEvent): StructuringDraft =>
    Match.value(event).pipe(
      Match.discriminatorsExhaustive("kind")({
        opened: () => draft,
        filed: ({ messageId, conversation, pass }) =>
          place(draft, { resolver, messageId, target: conversation, pass: Option.some(pass) }),
        smalltalk: ({ messageId, pass }) =>
          place(draft, { resolver, messageId, target: SMALLTALK, pass: Option.some(pass) }),
        moved: ({ messageId, to }) =>
          place(draft, { resolver, messageId, target: to, pass: Option.none() }),
        titled: ({ conversation, title }) => updateCard(draft, conversation, { titleText: title }),
        line: ({ conversation, line }) => updateCard(draft, conversation, { whereStands: line }),
        agreed: (agreed) => {
          const evidence = Array.filterMap(agreed.evidenceMessageIds, resolver.sent);

          return updateCard(draft, agreed.conversation, {
            agreedStatement: agreed.statement,
            agreedMessageId: Option.getOrNull(Array.head(evidence)),
            agreedEvidenceMessageIds: evidence,
            agreedProposalScore: resolver.agreedScore(agreed),
          });
        },
        status: (status) =>
          Option.match(HashMap.get(draft.conversations, status.conversation), {
            onNone: () => draft,
            onSome: (postId) => ({
              ...draft,
              phaseChanges: Array.append(draft.phaseChanges, {
                postId,
                phase: status.phase,
                changeId: resolver.changeId(status),
                evidenceAt: resolver.evidenceAt(status),
                cause: "model",
                why: status.why,
                waitingOnMemberIds: Array.filterMap(status.waitingOn, resolver.person),
                waitingOnRoom: status.phase === "waiting" && status.waitingOn.length === 0,
              } satisfies DraftPhaseChange),
            }),
          }),
        runCard: () => draft,
        callCard: () => draft,
        callTopic: () => draft,
      }),
    );

export const foldStructuringDraft = ({
  events,
  resolver,
  conversations,
  revisions,
}: FoldStructuringDraftOptions) => {
  const initial: StructuringDraft = {
    placements: [],
    newConversations: [],
    cardUpdates: [],
    phaseChanges: [],
    conversations,
    created: HashSet.empty(),
    revisions,
  };

  return Array.reduce(events, initial, addEvent(resolver));
};

export const isEmptyDraft = ({ placements, cardUpdates, phaseChanges }: StructuringDraft) =>
  !(
    Array.isNonEmptyReadonlyArray(placements) ||
    Array.isNonEmptyReadonlyArray(cardUpdates) ||
    Array.isNonEmptyReadonlyArray(phaseChanges)
  );
