import type { ThemeScheme } from "@/lib/theme";
import type { MemberProfileView, ProfileContactRow, ProfileLinkView, ProfileTint } from "./types";
import {
  detectProfileLinkKind,
  isBannerAccent,
  NEUTRAL_BANNER_ACCENT,
  phoneHref,
  profileBannerTints,
  profileLinkLabel,
} from "@reintersect/effect/schema";
import { Array, Option } from "effect";
import { API_URL } from "@/lib/constants";

const DIRECT_BANNER_SOURCE = /^(?:https?:|data:image\/)/iu;

export const PROFILE_CARD_SECTION = "profile-card";

export const memberBannerUri = (key: string) =>
  DIRECT_BANNER_SOURCE.test(key) ? key : `${API_URL}/asset/member-banner/${key}`;

export const profileTint = (accent: string | null, scheme: ThemeScheme): ProfileTint => {
  const resolved = accent !== null && isBannerAccent(accent) ? accent : NEUTRAL_BANNER_ACCENT;

  return { accent: resolved, tint: profileBannerTints(resolved)[scheme] };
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

interface ContactRowsOptions {
  readonly email: string | null;
  readonly phone: string | null;
}

export const profileContactRows = ({ email, phone }: ContactRowsOptions) =>
  Array.getSomes([
    Option.map(
      Option.fromNullable(email),
      (value): ProfileContactRow => ({ kind: "email", value, href: `mailto:${value}` }),
    ),
    Option.map(
      Option.fromNullable(phone),
      (value): ProfileContactRow => ({ kind: "phone", value, href: phoneHref(value) }),
    ),
  ]);
