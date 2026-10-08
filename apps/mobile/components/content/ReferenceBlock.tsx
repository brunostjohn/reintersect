import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { parseEmbedUrl } from "@reintersect/effect/schema/embeds";
import { Option } from "effect";
import { ReferenceEmbed } from "@/components/embeds/ReferenceEmbed";
import { LiveReferenceCard } from "./LiveReferenceCard";

export const renderReferenceBlock = (attrs: ExternalReferenceAttrs) =>
  attrs.provider === "web" && Option.isSome(parseEmbedUrl(attrs.url)) ? (
    <ReferenceEmbed attrs={attrs} />
  ) : (
    <LiveReferenceCard attrs={attrs} />
  );
