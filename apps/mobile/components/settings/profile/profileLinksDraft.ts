import type { ProfileLinkKind } from "@reintersect/effect/schema";
import { detectProfileLinkKind, normalizeProfileLink } from "@reintersect/effect/schema";
import { Array, Option } from "effect";

export interface LinkDraft {
  readonly id: string;
  readonly value: string;
}

export const linksKey = (links: ReadonlyArray<string>) => Array.join(links, "\n");

interface LinkDraftsOptions {
  readonly links: ReadonlyArray<string>;
  readonly serial: number;
}

export const toLinkDrafts = ({ links, serial }: LinkDraftsOptions) =>
  Array.map(links, (value, index): LinkDraft => ({ id: `link-${serial + index}`, value }));

export const checkLinkDrafts = (drafts: ReadonlyArray<LinkDraft>) => {
  const checked = Array.filterMap(drafts, (draft) =>
    draft.value.trim().length > 0
      ? Option.some({ id: draft.id, link: normalizeProfileLink(draft.value) })
      : Option.none(),
  );

  return {
    invalidIds: Array.filterMap(checked, ({ id, link }) =>
      Option.isNone(link) ? Option.some(id) : Option.none(),
    ),
    links: Array.dedupe(Array.getSomes(Array.map(checked, ({ link }) => link))),
  };
};

export const linkDraftKind = (value: string) =>
  Option.match(normalizeProfileLink(value), {
    onNone: (): ProfileLinkKind => "website",
    onSome: detectProfileLinkKind,
  });
