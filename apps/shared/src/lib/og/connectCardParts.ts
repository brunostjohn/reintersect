import type {
  ConnectCardFact,
  ConnectCardGlyph,
  ConnectCardImages,
  ConnectCardTile,
} from "./connectTypes";
import type { RecapCardFace } from "./types";
import { Option } from "effect";
import { personInitials } from "$lib/initials";
import { cardWorkspace, facehashFace } from "./facesCard";

const loadedImage = (images: ConnectCardImages, url: string | null) =>
  Option.flatMap(Option.fromNullable(url), (source) => Option.fromNullable(images.get(source)));

interface ConnectCardPerson {
  readonly id: string;
  readonly name: string;
  readonly avatarUrl: string | null;
}

export const connectCardFace =
  (images: ConnectCardImages) =>
  ({ id, name, avatarUrl }: ConnectCardPerson) =>
    Option.match(loadedImage(images, avatarUrl), {
      onSome: (src): RecapCardFace => ({ kind: "photo", key: id, src }),
      onNone: (): RecapCardFace => facehashFace({ key: id, initials: personInitials(name) }),
    });

export interface ConnectTileSource {
  readonly key: string;
  readonly name: string;
  readonly logoUrl: string | null;
  readonly badge: ConnectCardGlyph | null;
}

export const connectCardTile =
  (images: ConnectCardImages) =>
  ({ key, name, logoUrl, badge }: ConnectTileSource) =>
    ({
      key,
      badge,
      ...cardWorkspace({ name, logo: Option.getOrNull(loadedImage(images, logoUrl)) }),
    }) satisfies ConnectCardTile;

export const connectFact = (text: string) => ({ text, accent: false }) satisfies ConnectCardFact;
