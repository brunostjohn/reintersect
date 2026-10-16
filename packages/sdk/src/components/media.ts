import type { AudienceProps } from "./vocabulary";
import { audienceAttr, catalogElement } from "./element";

interface ImageBase extends AudienceProps {
  readonly src: string;
  readonly aspect?: "1:1" | "4:3" | "16:9" | "auto";
  readonly size?: "thumb" | "sm" | "md" | "full";
}

export type ImageProps =
  | (ImageBase & { readonly alt: string; readonly decorative?: false })
  | (ImageBase & { readonly decorative: true; readonly alt?: never });

export interface FileProps extends AudienceProps {
  readonly name: string;
  readonly href: string;
  readonly sizeBytes?: number;
  readonly mimeType?: string;
}

export interface ReferenceProps extends AudienceProps {
  readonly url: string;
  readonly display?: "chip" | "block" | "link";
}

export const Image = ({ alt, aspect, audience, decorative, size, src }: ImageProps) =>
  catalogElement("uiImage", {
    alt,
    aspect: aspect ?? "auto",
    audience: audienceAttr(audience),
    decorative,
    size: size ?? "md",
    src,
  });

export const File = ({ audience, href, mimeType, name, sizeBytes }: FileProps) =>
  catalogElement("uiFile", { audience: audienceAttr(audience), href, mimeType, name, sizeBytes });

export const Reference = ({ audience, display, url }: ReferenceProps) =>
  catalogElement("uiReference", {
    audience: audienceAttr(audience),
    display: display ?? "chip",
    url,
  });
