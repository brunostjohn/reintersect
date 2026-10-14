import type { ProfileLinkKind } from "@reintersect/effect/schema";
import type { ActorUser } from "$lib/identity/actorIdentity";
import type { MemberStatusSource } from "$lib/presence/types";

export interface MemberCardPerson extends MemberStatusSource {
  readonly subtitle: string | null;
  readonly timeZone: string | null;
  readonly user?: ActorUser | null;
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
