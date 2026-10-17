import type { MdxAttributes, MdxToken } from "./types";
import { m } from "@reintersect/copy/messages";
import { videoMomentText } from "@reintersect/tiptap/isomorphic";
import { useTiptapContentOptions } from "@reintersect/tiptap/react-native";
import { Badge, Text } from "@reintersect/ui-react-native";
import { Text as InlineText, View } from "react-native";
import { safeAgentLink, useOpenAgentLink } from "@/components/agents/AgentLink";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { enumAttr, numberAttr, stringAttr } from "./attrs";
import { MdxMention } from "./MdxMention";

const BADGE_VARIANTS = ["secondary", "default", "outline", "destructive"] as const;

const KEY_GLYPHS: Readonly<Record<string, string>> = {
  mod: "⌘",
  cmd: "⌘",
  meta: "⌘",
  ctrl: "⌃",
  control: "⌃",
  shift: "⇧",
  alt: "⌥",
  opt: "⌥",
  option: "⌥",
  enter: "↵",
  return: "↵",
  esc: "⎋",
  escape: "⎋",
  tab: "⇥",
  space: "␣",
  backspace: "⌫",
  delete: "⌦",
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
};

const keyGlyph = (piece: string) =>
  KEY_GLYPHS[piece.toLowerCase()] ?? (piece.length === 1 ? piece.toUpperCase() : piece);

const MdxBadge = ({ attributes }: { attributes: MdxAttributes }) => {
  const label = stringAttr(attributes.label) ?? "";
  const variant = enumAttr({
    values: BADGE_VARIANTS,
    value: attributes.variant,
    fallback: "secondary",
  });
  if (label.length === 0) return null;

  return (
    <View className="translate-y-[3px]">
      <Badge.Root variant={variant}>
        <Text>{label}</Text>
      </Badge.Root>
    </View>
  );
};

const MdxKbd = ({ attributes }: { attributes: MdxAttributes }) => {
  const pieces = (stringAttr(attributes.keys) ?? "")
    .split("+")
    .map((piece) => piece.trim())
    .filter((piece) => piece.length > 0)
    .map(keyGlyph);
  if (pieces.length === 0) return null;

  return (
    <View className="translate-y-[3px] rounded-md border border-border bg-muted px-1.5 py-px">
      <Text className="text-caption1 text-muted-foreground">{pieces.join(" ")}</Text>
    </View>
  );
};

const MdxCite = ({ attributes }: { attributes: MdxAttributes }) => {
  const openLink = useOpenAgentLink();
  const url = safeAgentLink(stringAttr(attributes.url) ?? "");
  if (url === null) return null;

  return (
    <InlineText
      accessibilityRole="link"
      className="text-muted-foreground underline"
      onPress={() => openLink(url)}
    >
      {` ${new URL(url).hostname}`}
    </InlineText>
  );
};

const MdxAssetRef = ({ attributes }: { attributes: MdxAttributes }) => {
  const { onPressFile, onPressVideoMoment } = useTiptapContentOptions();
  const assetId = stringAttr(attributes.assetId);
  const seconds = numberAttr(attributes.time);
  const page = stringAttr(attributes.page);
  const label = stringAttr(attributes.label) ?? "";
  if (assetId === undefined) return null;
  if (seconds !== undefined && seconds >= 0) {
    const moment = { assetId, timeMs: Math.round(seconds * 1000), label };
    return (
      <InlineText
        accessibilityRole="link"
        className="font-medium underline"
        onPress={guardMenuPress(() => onPressVideoMoment?.(moment))}
      >
        {videoMomentText(moment).trim()}
      </InlineText>
    );
  }
  const fileLabel =
    page === undefined ? m.common_labels_file() : m.agents_mdx_asset_ref_page({ page });

  return (
    <InlineText
      accessibilityRole="link"
      className="font-medium underline"
      onPress={guardMenuPress(() =>
        onPressFile?.({ id: assetId, title: null, size: null, type: null, file: null }),
      )}
    >
      {label || fileLabel}
    </InlineText>
  );
};

export const MdxInline = ({ token }: { token: MdxToken }) => {
  const { attributes } = token;
  switch (token.tagName) {
    case "Mention":
      return <MdxMention attributes={attributes} />;
    case "Badge":
      return <MdxBadge attributes={attributes} />;
    case "Kbd":
      return <MdxKbd attributes={attributes} />;
    case "Cite":
      return <MdxCite attributes={attributes} />;
    case "AssetRef":
    case "VideoMoment":
      return <MdxAssetRef attributes={attributes} />;
    default:
      return null;
  }
};
