import type { PersonMergeReason } from "@reintersect/database/zero";
import type { VoiceTarget } from "@reintersect/zero/mutations";

export type PersonKind = "member" | "external";

export type WhosThisScope =
  | { readonly kind: "circle"; readonly teamId: string; readonly teamSlug: string }
  | { readonly kind: "direct"; readonly memberIds: ReadonlyArray<string> };

export interface WhosThisUser {
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly image?: string | null;
  readonly imageTransformedAt?: number | null;
  readonly name?: string | null;
}

export interface WhosThisCandidate {
  readonly personId: string;
  readonly name: string;
  readonly memberId: string | null;
  readonly detail: string | null;
  readonly user: WhosThisUser | null;
}

export type WhosThisAction =
  | {
      readonly kind: "label" | "relabel";
      readonly target: VoiceTarget;
      readonly number: number | null;
    }
  | { readonly kind: "merge"; readonly personId: string; readonly name: string };

export type VoiceDisplayState = "named" | "probable" | "suggested" | "unnamed";

export interface PersonFaceSource {
  readonly personId: string | null;
  readonly memberId: string | null;
  readonly name: string | null;
  readonly user: WhosThisUser | null;
}

export type PersonCardPhase = "loading" | "ready" | "failed" | "missing";

export interface PersonCardPerson {
  readonly personId: string;
  readonly name: string;
  readonly kind: PersonKind;
  readonly memberId: string | null;
  readonly company: string | null;
  readonly user: WhosThisUser | null;
}

export interface PersonMergeView {
  readonly id: string;
  readonly otherPersonId: string;
  readonly otherName: string;
  readonly reason: PersonMergeReason;
}

export interface PersonWaitView {
  readonly id: string;
  readonly personId: string;
  readonly name: string;
  readonly why: string;
  readonly since: number;
  readonly conversationTitle: string | null;
  readonly probable: boolean;
}

export interface ExternalWaitPersonSource {
  readonly id: string;
  readonly name: string;
  readonly kind: PersonKind;
}

export interface ExternalWaitSource {
  readonly id: string;
  readonly why: string;
  readonly since: number;
  readonly resolvedAt?: number | null;
  readonly probable: boolean;
  readonly person?: ExternalWaitPersonSource | null | undefined;
}

export interface ExternalWaitCardSource {
  readonly titleText: string;
  readonly externalWaits: ReadonlyArray<ExternalWaitSource>;
}

export interface ExternalPromiseUserSource {
  readonly name?: string | null;
  readonly firstName?: string | null;
  readonly lastName?: string | null;
}

export interface ExternalPromiseOwedToSource {
  readonly user?: ExternalPromiseUserSource | null | undefined;
}

export interface ExternalPromiseSource {
  readonly id: string;
  readonly personId: string;
  readonly text: string;
  readonly dueAt: number | null;
  readonly probable: boolean;
  readonly person?: Pick<ExternalWaitPersonSource, "name"> | null | undefined;
  readonly owedTo?: ExternalPromiseOwedToSource | null | undefined;
}

export interface PersonPromiseView {
  readonly id: string;
  readonly personId: string;
  readonly ownerName: string;
  readonly text: string;
  readonly dueAt: number | null;
  readonly owedToName: string | null;
  readonly probable: boolean;
}

export type PersonEncounterKind = "meeting" | "memo";

export interface PersonEncounter {
  readonly key: string;
  readonly kind: PersonEncounterKind;
  readonly title: string | null;
  readonly at: number;
  readonly href: string | null;
}

export interface MetInSlugSource {
  readonly slug: string;
}

export interface MetInPostSource {
  readonly title: unknown;
  readonly aiGeneratedTitle: string | null;
}

export interface MetInCallSource {
  readonly id: string;
  readonly title: string | null;
  readonly postId: string | null;
  readonly dmMemberAId: string | null;
  readonly dmMemberBId: string | null;
  readonly startedAt: number | null;
  readonly createdAt: number;
  readonly team?: MetInSlugSource | null | undefined;
  readonly post?: MetInPostSource | null | undefined;
}

export interface MetInMessageSource {
  readonly id: string;
  readonly fromMemberId: string;
  readonly toMemberId: string;
}

export interface MetInMemoSource {
  readonly id: string;
  readonly createdAt: number;
  readonly summary: unknown;
  readonly commentId: string | null;
  readonly team?: MetInSlugSource | null | undefined;
  readonly memberChatMessage?: MetInMessageSource | null | undefined;
}

export interface MetInParticipantSource {
  readonly call?: MetInCallSource | null | undefined;
}

export interface MetInSpeakerSource {
  readonly memo?: MetInMemoSource | null | undefined;
}

export interface PersonMetInSource {
  readonly callParticipants: ReadonlyArray<MetInParticipantSource>;
  readonly memoSpeakers: ReadonlyArray<MetInSpeakerSource>;
}

export type PersonCardAudience = WhosThisScope | null;

export interface PersonCardContext {
  readonly audience?: PersonCardAudience;
  readonly waits?: ReadonlyArray<PersonWaitView>;
  readonly encounters?: ReadonlyArray<PersonEncounter> | null;
}
