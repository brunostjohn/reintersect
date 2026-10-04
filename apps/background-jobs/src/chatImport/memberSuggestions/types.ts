import type { HashSet, Option } from "effect";
import type { ReasoningEffort } from "#ai";
import type { ChatImportProvider } from "#chatImport/types";

export interface SuggestionMember {
  readonly memberId: string;
  readonly name: string;
  readonly emailLocalPart: string | null;
}

export interface SuggestionPerson {
  readonly personId: string;
  readonly displayName: string;
  readonly realName: string;
  readonly username: string | null;
  readonly emailLocalPart: string | null;
}

export interface SuggestMemberMatchesOptions {
  readonly provider: ChatImportProvider;
  readonly members: ReadonlyArray<SuggestionMember>;
  readonly people: ReadonlyArray<SuggestionPerson>;
}

export interface MemberSuggestion {
  readonly personId: string;
  readonly memberId: string;
}

export interface NormalizedIdentity {
  readonly original: string;
  readonly readable: string;
  readonly fused: string;
  readonly words: ReadonlyArray<ReadonlyArray<string>>;
  readonly tokens: ReadonlyArray<string>;
}

export type NameWords = ReadonlyArray<ReadonlyArray<string>>;

export interface MemberProfile {
  readonly member: SuggestionMember;
  readonly words: NameWords;
  readonly first: Option.Option<ReadonlyArray<string>>;
  readonly last: Option.Option<ReadonlyArray<string>>;
  readonly fused: ReadonlyArray<string>;
  readonly handlePatterns: ReadonlyArray<string>;
  readonly initials: Option.Option<string>;
  readonly email: Option.Option<string>;
}

export interface PersonProfile {
  readonly person: SuggestionPerson;
  readonly tokens: ReadonlyArray<string>;
  readonly tokenSet: HashSet.HashSet<string>;
  readonly fused: HashSet.HashSet<string>;
  readonly letters: HashSet.HashSet<string>;
  readonly handles: HashSet.HashSet<string>;
  readonly nameFields: ReadonlyArray<NameWords>;
}

export interface MatchEvidence {
  readonly first: number;
  readonly last: number;
  readonly surnameOnly: boolean;
  readonly fused: boolean;
  readonly fullFused: boolean;
  readonly handlePattern: boolean;
  readonly compoundHandle: boolean;
  readonly firstAndInitial: boolean;
  readonly initials: boolean;
  readonly emailToken: boolean;
  readonly emailIdentity: boolean;
}

export type MatchGuard =
  | "weakEvidence"
  | "handlePointsElsewhere"
  | "conflictingName"
  | "fitsAnotherMember"
  | "anotherCandidateFits";

export interface ShortlistCandidate {
  readonly person: SuggestionPerson;
  readonly score: number;
  readonly alsoLooksLike: ReadonlyArray<string>;
}

export interface MatchRequest {
  readonly provider: ChatImportProvider;
  readonly member: SuggestionMember;
  readonly candidates: ReadonlyArray<ShortlistCandidate>;
}

export type MatchConfidence = "high" | "medium" | "low";

export type MatchClassifier = "jev" | "llm";

export interface MatchDecision {
  readonly memberId: string;
  readonly personId: string | null;
  readonly confidence: MatchConfidence;
}

export interface JevMatchSignals {
  readonly choice: number;
  readonly same: number;
  readonly firstNameOnly: number;
  readonly pointsElsewhere: number;
  readonly otherSame: number;
}

export interface MemberMatchOutcome {
  readonly decision: MatchDecision;
  readonly answeredBy: MatchClassifier | "none";
  readonly jevFallback: boolean;
  readonly invalid: boolean;
  readonly costUsd: number;
  readonly jevInputTokens: number;
  readonly jevSignals: JevMatchSignals | null;
  readonly guard: MatchGuard | null;
}

export interface MemberMatchSettings {
  readonly classifier: MatchClassifier;
  readonly llmModel: string;
  readonly reasoningEffort: ReasoningEffort;
  readonly jevModel: string;
  readonly floor: MatchConfidence;
}
