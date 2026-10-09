import type { Passport } from "@reintersect/effect/types/passport";
import type { PublicLink, PublicLinkEncoded } from "@reintersect/effect/types/publicLink";
import { Array, String } from "effect";

type PublicPassportLink = Extract<PublicLink | PublicLinkEncoded, { readonly kind: "passport" }>;

const liveAvatar = (url: string | null) =>
  url === null ? null : { image: url, imageTransformedAt: null };

const firstWord = (name: string) => Array.headNonEmpty(String.split(name, " "));

export const livePassportLink = <Link extends PublicPassportLink>(link: Link) => {
  const { sharer, workspace, payload } = link;
  const { passport } = payload;
  const avatar = liveAvatar(sharer.avatarUrl);

  return {
    ...link,
    link: { ...link.link, title: sharer.name },
    payload: {
      ...payload,
      passport: {
        ...passport,
        bearer: {
          ...passport.bearer,
          memberId: sharer.id,
          name: sharer.name,
          firstName: firstWord(sharer.name),
          avatar,
          workspace: { name: workspace.name, logo: liveAvatar(workspace.logoUrl) },
        },
        nodes: Array.map(passport.nodes, (node) =>
          node.band === "self" ? { ...node, name: sharer.name, avatar } : node,
        ),
      } satisfies Passport,
    },
  };
};
