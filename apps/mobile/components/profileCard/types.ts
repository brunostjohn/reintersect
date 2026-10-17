import type { ProfileLinkKind } from "@reintersect/effect/schema";

export interface ProfileCardUser {
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly name?: string | null;
}

export interface ProfileCardPerson {
  readonly subtitle: string | null;
  readonly timeZone: string | null;
  readonly user?: ProfileCardUser | null;
}

export interface MemberProfileView {
  readonly bio: string | null;
  readonly bannerImage: string | null;
  readonly bannerAccent: string | null;
  readonly links: ReadonlyArray<string>;
  readonly phone: string | null;
  readonly email: string | null;
  readonly shareEmail: boolean;
}

export interface ProfileLinkView {
  readonly url: string;
  readonly kind: ProfileLinkKind;
  readonly label: string;
}

export type ProfileContactKind = "email" | "phone";

export interface ProfileContactRow {
  readonly kind: ProfileContactKind;
  readonly value: string;
  readonly href: string;
}

export interface ProfileTint {
  readonly accent: string;
  readonly tint: string;
}

export interface ProfileCardRequest {
  readonly memberId: string;
}

export type ProfileCardVariant = "card" | "sheet";
