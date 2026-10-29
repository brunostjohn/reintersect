import type { ProvenanceMessageSource, ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { TiptapContentProvider, useTiptapContentOptions } from "@reintersect/tiptap/react-native";
import { Text } from "@reintersect/ui-react-native";
import { Array, HashMap, Option } from "effect";
import { ChevronRight } from "lucide-react-native";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { FitSheetList } from "@/components/lists/FitSheetList";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { ProvenanceResourceRow } from "@/components/ProvenanceResourceRow";
import { useCitedSource } from "@/hooks/useCitedSource";

const fallbackLabel = (kind: ProvenanceMessageSource["kind"]) => {
  if (kind === "post") return m.editor_provenance_open_post();
  if (kind === "reply") return m.editor_provenance_open_reply();
  if (kind === "coding_session") return m.editor_provenance_coding_session();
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

const TITLE_HEIGHT = 28;
const SOURCE_ROW_ESTIMATE = 64;

interface KeyedSource {
  readonly key: string;
  readonly source: ProvenanceSource;
}

const sourceKey = ({ kind, ref }: ProvenanceSource) => `${kind}:${ref}`;

const NO_SOURCES: readonly ProvenanceSource[] = [];

const keyedSources = (sources: readonly ProvenanceSource[]) =>
  Array.mapAccum(sources, HashMap.empty<string, number>(), (seen, source) => {
    const key = sourceKey(source);
    const repeats = Option.getOrElse(HashMap.get(seen, key), () => 0);
    const keyed: KeyedSource = { key: repeats === 0 ? key : `${key}:${repeats}`, source };

    return [HashMap.set(seen, key, repeats + 1), keyed];
  })[1];

interface ProvenanceSheetProps {
  sources: readonly ProvenanceSource[] | null;
  onClose: () => void;
}

export const ProvenanceSheet = ({ sources, onClose }: ProvenanceSheetProps) => {
  const [shownSources, setShownSources] = useState(sources);
  const afterDismissRef = useRef<(() => void) | null>(null);
  const latestClose = useRef(onClose);
  if (sources !== null && sources !== shownSources) setShownSources(sources);
  const items = useMemo(() => keyedSources(shownSources ?? NO_SOURCES), [shownSources]);

  useLayoutEffect(() => {
    latestClose.current = onClose;
  });

  const closeThen = useCallback((next: () => void) => {
    afterDismissRef.current = next;
    latestClose.current();
  }, []);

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
      <FitSheetList
        data={items}
        estimate={TITLE_HEIGHT + items.length * SOURCE_ROW_ESTIMATE}
        estimatedItemSize={SOURCE_ROW_ESTIMATE}
        keyExtractor={(item) => item.key}
        getItemType={({ source }) => (source.kind === "resource" ? "resource" : "message")}
        ListHeaderComponent={
          <Text accessibilityRole="header" className="px-4 pb-1 font-semibold text-headline">
            {m.editor_provenance_sources_title()}
          </Text>
        }
        renderItem={({ item: { source } }) =>
          source.kind === "resource" ? (
            <ProvenanceResourceRow source={source} onClose={closeThen} />
          ) : (
            <SourceRow source={source} onClose={closeThen} />
          )
        }
      />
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
