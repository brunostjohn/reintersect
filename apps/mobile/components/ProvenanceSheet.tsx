import type { ProvenanceMessageSource, ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { TiptapContentProvider, useTiptapContentOptions } from "@reintersect/tiptap/react-native";
import { Text } from "@reintersect/ui-react-native";
import { ChevronRight } from "lucide-react-native";
import { useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { ProvenanceResourceRow } from "@/components/ProvenanceResourceRow";
import { useCitedSource } from "@/hooks/useCitedSource";

const fallbackLabel = (kind: ProvenanceMessageSource["kind"]) => {
  if (kind === "post") return m.editor_provenance_open_post();
  if (kind === "reply") return m.editor_provenance_open_reply();
  return m.editor_provenance_resolution_note();
};

interface SourceRowProps {
  source: ProvenanceMessageSource;
  onClose: (then: () => void) => void;
}

const SourceRow = ({ source, onClose }: SourceRowProps) => {
  const { authorName, navigate, post } = useCitedSource(source);
  const postTitle = post ? plainTextFromContent(post.title as JSONContent).trim() : "";
  const title = authorName || postTitle || fallbackLabel(source.kind);
  const meta = source.kind === "reply" ? m.common_labels_replied() : undefined;
  const context = source.kind === "post" && authorName ? postTitle : "";

  const open = () => {
    if (post) onClose(navigate);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, meta, context].filter(Boolean).join(" ")}
      accessibilityState={{ disabled: !post }}
      disabled={!post}
      onPress={open}
      className="min-h-11 flex-row items-center gap-3 px-4 py-3 active:bg-accent"
    >
      <View className="min-w-0 flex-1 gap-1">
        <Text className="text-subhead" numberOfLines={1}>
          <Text className="font-medium text-subhead">{title}</Text>
          {meta ? <Text className="text-muted-foreground text-subhead">{` ${meta}`}</Text> : null}
        </Text>
        {context ? (
          <Text className="text-footnote text-muted-foreground" numberOfLines={1}>
            {context}
          </Text>
        ) : null}
        {source.quote ? (
          <Text className="text-body text-foreground/85" numberOfLines={3}>
            {source.quote}
          </Text>
        ) : null}
        {post ? null : (
          <Text className="text-footnote text-tertiary">
            {m.editor_provenance_message_unavailable()}
          </Text>
        )}
      </View>
      {post ? <Icon icon={ChevronRight} size={16} tone="tertiary" /> : null}
    </Pressable>
  );
};

interface ProvenanceSheetProps {
  sources: readonly ProvenanceSource[] | null;
  onClose: () => void;
}

export const ProvenanceSheet = ({ sources, onClose }: ProvenanceSheetProps) => {
  const [shownSources, setShownSources] = useState(sources);
  const afterDismissRef = useRef<(() => void) | null>(null);
  if (sources !== null && sources !== shownSources) setShownSources(sources);

  const closeThen = (next: () => void) => {
    afterDismissRef.current = next;
    onClose();
  };

  return (
    <GlassSheet
      open={sources !== null}
      onClose={onClose}
      onDismiss={() => {
        afterDismissRef.current?.();
        afterDismissRef.current = null;
      }}
      testID="provenanceSheet"
    >
      <ScrollView>
        <Text accessibilityRole="header" className="px-4 pb-1 font-semibold text-headline">
          {m.editor_provenance_sources_title()}
        </Text>
        {(shownSources ?? []).map((source, index) =>
          source.kind === "resource" ? (
            <ProvenanceResourceRow
              // biome-ignore lint/suspicious/noArrayIndexKey: repeated citations have no distinct persisted identifier
              key={`${source.kind}:${source.ref}:${index}`}
              source={source}
              onClose={closeThen}
            />
          ) : (
            <SourceRow
              // biome-ignore lint/suspicious/noArrayIndexKey: repeated citations have no distinct persisted identifier
              key={`${source.kind}:${source.ref}:${index}`}
              source={source}
              onClose={closeThen}
            />
          ),
        )}
      </ScrollView>
    </GlassSheet>
  );
};

export const ProvenanceSheetScope = ({ children }: { children: ReactNode }) => {
  const contentOptions = useTiptapContentOptions();
  const [sources, setSources] = useState<readonly ProvenanceSource[] | null>(null);

  return (
    <TiptapContentProvider {...contentOptions} onPressProvenance={setSources}>
      {children}
      <ProvenanceSheet sources={sources} onClose={() => setSources(null)} />
    </TiptapContentProvider>
  );
};
