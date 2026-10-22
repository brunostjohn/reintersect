import type { Option } from "effect";
import type { Font } from "satori";
import type { SharedRecapChrome } from "$lib/types";

export type OgStyle = Readonly<Record<string, string | number>>;

export type OgNode = OgElement | string;

export interface OgElementProps {
  readonly style?: OgStyle;
  readonly children?: OgNode | readonly OgNode[];
  readonly [attribute: string]: unknown;
}

export interface OgElement {
  readonly type: string;
  readonly key: null;
  readonly props: OgElementProps;
}

export interface RecapCardPhoto {
  readonly kind: "photo";
  readonly key: string;
  readonly src: string;
}

export interface RecapCardFacehash {
  readonly kind: "facehash";
  readonly key: string;
  readonly src: string;
  readonly initials: string;
  readonly tilt: { readonly x: number; readonly y: number };
}

export type RecapCardFace = RecapCardPhoto | RecapCardFacehash;

export interface RecapCardDot {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly face: RecapCardFace | null;
  readonly accent: boolean;
}

export interface RecapCardWorkspace {
  readonly logo: string | null;
  readonly initial: string;
  readonly color: string;
}

export interface RecapCard {
  readonly title: string;
  readonly headline: string | null;
  readonly workspace: RecapCardWorkspace;
  readonly workspaceName: string;
  readonly facts: string | null;
  readonly dots: readonly RecapCardDot[];
}

export type RecapCardSource = Pick<SharedRecapChrome, "call" | "summary" | "participants">;

export type RecapCardParticipant = RecapCardSource["participants"][number];

export interface RecapCardImages {
  readonly photos: ReadonlyMap<string, string>;
  readonly logo: string | null;
}

export type OgAssetLoader = (languageCode: string, segment: string) => Promise<string | Font[]>;

export type ErrorCardId = "unavailable" | "writing" | "linkUnavailable";

export interface ErrorCard {
  readonly id: ErrorCardId;
  readonly title: string;
  readonly detail: string | null;
  readonly writtenDots: number;
}

export interface AppleEmojiFont {
  readonly ppem: number;
  readonly image: (grapheme: string) => Option.Option<Uint8Array>;
}

export type OgTextMeasure = (text: string, weight: number) => number;
