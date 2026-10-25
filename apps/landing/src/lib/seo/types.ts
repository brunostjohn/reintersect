import type { JsonLdProps, MetaTagsProps } from "svelte-meta-tags";
import type { ABOUT_COPY } from "$lib/copy/about";

export type SeoPath = "/" | "/about" | "/compare/slack" | "/integrations" | "/desktop";

export type JsonLdSchema = NonNullable<JsonLdProps["schema"]>;

export type AboutPerson = (typeof ABOUT_COPY.people)[number];

export interface ShareImage {
  url: string;
  width: number;
  height: number;
  alt: string;
}

export interface SeoPage {
  path: SeoPath;
  url: string;
  title: string;
  description: string;
  markdownPath: string;
  markdownUrl: string;
  revision: string;
  shareImage: ShareImage;
}

export interface RouteHead {
  metaTags: MetaTagsProps;
  jsonLd: JsonLdSchema;
  markdownUrl: string;
}

export interface MarkdownLink {
  text: string;
  href: string;
}
