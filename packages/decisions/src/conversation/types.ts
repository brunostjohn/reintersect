import type { Option } from "effect";
import type {
  DecisionConversation,
  DecisionMember,
  DecisionMessage,
  DecisionObjectReference,
} from "./schemas";
import { HashMap, Schema } from "effect";
import { IdentifierSchema } from "#shared/schemaPrimitives";

export const MemberIdSchema = IdentifierSchema.pipe(Schema.brand("DecisionMemberId"));
export const MessageIdSchema = IdentifierSchema.pipe(Schema.brand("DecisionMessageId"));

export type MemberId = typeof MemberIdSchema.Type;
export type MessageId = typeof MessageIdSchema.Type;

export const decisionObjectReferenceKey = (
  reference: Pick<DecisionObjectReference, "kind" | "referenceId">,
) => `${reference.kind}:${reference.referenceId}`;

export const isAppMember = (member: Pick<DecisionMember, "kind">) => member.kind === "app";

export const memberPromptName = (member: Pick<DecisionMember, "displayName" | "kind">) =>
  isAppMember(member) ? `${member.displayName} (app)` : member.displayName;

export interface EntityLookup<K, V> {
  readonly get: (key: K) => Option.Option<V>;
  readonly has: (key: K) => boolean;
  readonly values: () => readonly V[];
}

export const createEntityLookup = <K, V>(
  map: HashMap.HashMap<K, V>,
  orderedValues: readonly V[],
) => ({
  get: (key: K) => HashMap.get(map, key),
  has: (key: K) => HashMap.has(map, key),
  values: () => orderedValues,
});

export type IndexedMember = Omit<DecisionMember, "memberId"> & {
  readonly memberId: MemberId;
};

export type IndexedMessage = Omit<
  DecisionMessage,
  "messageId" | "authorMemberId" | "parentMessageId"
> & {
  readonly messageId: MessageId;
  readonly authorMemberId: MemberId;
  readonly parentMessageId: MessageId | null;
  readonly text: string;
};

export interface ConversationIndex {
  readonly members: EntityLookup<string, IndexedMember>;
  readonly messages: EntityLookup<string, IndexedMessage>;
  readonly references: EntityLookup<string, DecisionObjectReference>;
  readonly titleText: string;
  readonly rootMessage: Option.Option<IndexedMessage>;
  readonly resolutionNote: Option.Option<IndexedMessage>;
}

export interface PreparedDecisionConversation {
  readonly conversation: DecisionConversation;
  readonly index: ConversationIndex;
}
