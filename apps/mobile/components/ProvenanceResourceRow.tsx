import type { ProvenanceResourceSource } from "@reintersect/tiptap/isomorphic";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp, withoutTypographicDashes } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { Match } from "effect";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ArrowUpRight, Globe, Video } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Icon } from "@/components/native/Icon";
import { useCitedSource } from "@/hooks/useCitedSource";
import { redirectUrlToRoute } from "@/lib/routes";
import { showToast } from "@/lib/toast";

type ResourceProvider = ProvenanceResourceSource["provider"];

type ResourceVia = NonNullable<ProvenanceResourceSource["via"]>;

const MARK_SIZE = 16;

const providerLabel = (provider: ResourceProvider) =>
  Match.value(provider).pipe(
    Match.when("github", () => m.editor_references_github_provider_label()),
    Match.when("granola", () => m.editor_references_granola_provider_label()),
    Match.when("linear", () => m.editor_references_linear_provider_label()),
    Match.when("web", () => m.editor_references_web_provider_label()),
    Match.when("reintersect", () => m.editor_references_reintersect_provider_label()),
    Match.exhaustive,
  );

const sharedInLabel = (kind: ResourceVia["kind"]) =>
  Match.value(kind).pipe(
    Match.when("post", () => m.editor_provenance_resource_shared_in_post()),
    Match.whenOr("reply", "chat_message", "dm_message", "agent_message", () =>
      m.editor_provenance_resource_shared_in_reply(),
    ),
    Match.whenOr("resolution_note", "decision", () =>
      m.editor_provenance_resource_shared_in_resolution_note(),
    ),
    Match.when("coding_session", () => m.editor_provenance_resource_shared_in_coding_session()),
    Match.exhaustive,
  );

const partLabel = (source: ProvenanceResourceSource) => {
  if (source.provider === "reintersect") {
    return m.editor_references_call_anchor_moment({
      time: formatVideoTimestamp(source.part.call.startMs),
    });
  }
  const { part } = source;
  return Match.value(part.kind).pipe(
    Match.when("body", () =>
      source.provider === "web"
        ? m.editor_provenance_resource_part_page()
        : m.editor_provenance_resource_part_description(),
    ),
    Match.when("comment", () =>
      part.author === null
        ? m.editor_provenance_resource_part_comment()
        : m.editor_provenance_resource_part_comment_by({ author: part.author }),
    ),
    Match.when("summary", () => m.editor_provenance_resource_part_summary()),
    Match.when("transcript", () => m.editor_references_granola_transcript()),
    Match.exhaustive,
  );
};

const navigationLabel = (source: ProvenanceResourceSource, title: string) =>
  source.provider === "reintersect"
    ? m.editor_quote_call_link_label({ time: formatVideoTimestamp(source.part.call.startMs) })
    : m.editor_provenance_resource_open_label({
        resource: title,
        provider: providerLabel(source.provider),
      });

const ResourceMark = ({ provider }: { provider: ResourceProvider }) => {
  if (provider === "reintersect") {
    return <Icon icon={Video} size={MARK_SIZE} tone="secondary" />;
  }
  if (provider === "web") {
    return <Icon icon={Globe} size={MARK_SIZE} tone="secondary" />;
  }
  return <BrandLogo name={provider} size={MARK_SIZE} tone="secondary" />;
};

interface ResourceViaLinkProps {
  via: ResourceVia;
  onClose: (then: () => void) => void;
}

const ResourceViaLink = ({ via, onClose }: ResourceViaLinkProps) => {
  const { authorName, navigate, post } = useCitedSource(via);
  if (!post) return null;

  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => onClose(navigate)}
      className="min-h-11 justify-center pr-4 pl-12 active:opacity-60"
    >
      <Text className="text-footnote text-muted-foreground">
        {authorName ? `${m.editor_provenance_resource_shared_by({ author: authorName })} ` : null}
        <Text className="text-footnote text-muted-foreground underline">
          {sharedInLabel(via.kind)}
        </Text>
      </Text>
    </Pressable>
  );
};

export interface ProvenanceResourceRowProps {
  source: ProvenanceResourceSource;
  onClose: (then: () => void) => void;
}

export const ProvenanceResourceRow = ({ source, onClose }: ProvenanceResourceRowProps) => {
  const router = useRouter();
  const title = withoutTypographicDashes(source.label);
  const href = source.part.url ?? source.url;

  const open = () =>
    onClose(() => {
      const route = redirectUrlToRoute(href);
      if (route) {
        router.push(route);
        return;
      }
      void WebBrowser.openBrowserAsync(href).catch((error) => {
        captureException(error);
        showToast({ kind: "error", title: m.mobile_rich_link_open_failed() });
      });
    });

  return (
    <View>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={navigationLabel(source, title)}
        onPress={open}
        className="min-h-11 flex-row items-start gap-3 px-4 py-3 active:bg-accent"
      >
        <View className="h-5 w-5 items-center justify-center">
          <ResourceMark provider={source.provider} />
        </View>
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-body" numberOfLines={1}>
            {title}
          </Text>
          <Text className="text-caption1 text-muted-foreground uppercase">{partLabel(source)}</Text>
          {source.provider === "reintersect" ? (
            <Text className="text-footnote text-muted-foreground">
              {`${m.calls_stage_speaker()}: ${source.part.author ?? m.editor_provenance_unknown_author()}`}
            </Text>
          ) : null}
          <Text className="text-muted-foreground text-subhead" numberOfLines={3}>
            {source.quote}
          </Text>
        </View>
        <Icon icon={ArrowUpRight} size={16} tone="tertiary" />
      </Pressable>
      {source.via === null ? null : <ResourceViaLink via={source.via} onClose={onClose} />}
    </View>
  );
};
