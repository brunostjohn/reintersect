import type { MemberProfileView, ProfileLinkView } from "./types";
import {
  detectProfileLinkKind,
  NEUTRAL_BANNER_ACCENT,
  profileBannerTints,
  profileLinkLabel,
} from "@reintersect/effect/schema";
import { Array } from "effect";
import { getRedirectUrl } from "$lib/utils";

const DIRECT_BANNER_SOURCE = /^(?:https?:|blob:|data:image\/)/iu;

export const PROFILE_CARD_SECTION_ID = "profile-card";

export const PROFILE_CARD_HREF = `/settings/profile#${PROFILE_CARD_SECTION_ID}`;

export const memberBannerUrl = (key: string) =>
  DIRECT_BANNER_SOURCE.test(key) ? key : getRedirectUrl("member-banner", key);

export const profileTintStyle = (accent: string | null) => {
  const tints = profileBannerTints(accent ?? NEUTRAL_BANNER_ACCENT);

  return `--profile-accent:${accent ?? NEUTRAL_BANNER_ACCENT};--profile-tint-light:${tints.light};--profile-tint-dark:${tints.dark}`;
};

export const profileLinkViews = (links: ReadonlyArray<string>) =>
  Array.map(
    links,
    (url): ProfileLinkView => ({
      url,
      kind: detectProfileLinkKind(url),
      label: profileLinkLabel(url),
    }),
  );

export const sharedEmail = (profile: MemberProfileView | null) =>
  profile?.shareEmail && profile.email ? profile.email : null;

export const hasProfileDetails = (profile: MemberProfileView | null) =>
  Boolean(profile?.bio || profile?.links.length || profile?.phone || sharedEmail(profile));
