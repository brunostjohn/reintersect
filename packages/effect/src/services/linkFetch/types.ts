export type LinkIconRel = "icon" | "shortcut icon" | "apple-touch-icon";

export interface LinkIconCandidate {
  readonly href: string;
  readonly rel: LinkIconRel;
  readonly sizes?: string;
  readonly type?: string;
}

export interface LinkHtmlMeta {
  readonly title?: string;
  readonly description?: string;
  readonly siteName?: string;
  readonly imageUrl?: string;
  readonly video: string | null;
  readonly lang?: string;
  readonly canonicalUrl?: string;
  readonly ogType?: string;
  readonly publishedAt?: string;
  readonly modifiedAt?: string;
  readonly author?: string;
  readonly iconCandidates: ReadonlyArray<LinkIconCandidate>;
}

export type LinkPageKind = "html" | "pdf" | "other";

export interface LinkPage {
  readonly finalUrl: string;
  readonly contentType: string;
  readonly kind: LinkPageKind;
  readonly html?: string;
  readonly bytes?: Uint8Array;
  readonly truncated: boolean;
}

export interface LinkImage {
  readonly finalUrl: string;
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

export interface FetchLinkImageOptions {
  readonly maxBytes: number;
}
