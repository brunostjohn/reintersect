import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { ReferenceChip } from "@reintersect/tiptap/react-native";
import { useLiveReference } from "./useLiveReference";

const LiveReferenceChip = ({ attrs }: { attrs: ExternalReferenceAttrs }) => {
  const { title, removed } = useLiveReference(attrs);

  return <ReferenceChip attrs={attrs} title={title} removed={removed} />;
};

export const renderReferenceChip = (attrs: ExternalReferenceAttrs) => (
  <LiveReferenceChip attrs={attrs} />
);
