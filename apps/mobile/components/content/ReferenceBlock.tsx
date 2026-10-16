import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { parseEmbedUrl } from "@reintersect/effect/schema/embeds";
import { Option } from "effect";
import { ReferenceEmbed } from "@/components/embeds/ReferenceEmbed";
import { IntegrationReferenceBlock } from "./integrationReference";
import { LiveReferenceCard } from "./LiveReferenceCard";

export const renderReferenceBlock = (attrs: ExternalReferenceAttrs) => {
  if (attrs.provider === "integration") return <IntegrationReferenceBlock attrs={attrs} />;

  return attrs.provider === "web" && Option.isSome(parseEmbedUrl(attrs.url)) ? (
    <ReferenceEmbed attrs={attrs} />
  ) : (
    <LiveReferenceCard attrs={attrs} />
  );
};
