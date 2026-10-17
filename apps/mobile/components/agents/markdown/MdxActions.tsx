import type { MdxBlockProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { ContentCard } from "@reintersect/tiptap/react-native";
import { Button, cn, Text } from "@reintersect/ui-react-native";
import { ArrowUpRight, Globe } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { safeAgentLink, useOpenAgentLink } from "@/components/agents/AgentLink";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { enumAttr, mdxChildren, stringAttr } from "./attrs";
import { useAgentMarkdownSend } from "./sendContext";

const BUTTON_VARIANTS = ["default", "secondary", "outline", "ghost", "link"] as const;

export const MdxButton = ({ token }: MdxBlockProps) => {
  const openLink = useOpenAgentLink();
  const href = stringAttr(token.attributes.href);
  const label = stringAttr(token.attributes.label) ?? href ?? "";
  const variant = enumAttr({
    values: BUTTON_VARIANTS,
    value: token.attributes.variant,
    fallback: "default",
  });
  const safe = href === undefined ? null : safeAgentLink(href);
  if (safe === null) return label ? <Text>{label}</Text> : null;

  return (
    <Button
      variant={variant}
      size="sm"
      accessibilityRole="link"
      className="self-start"
      onPress={() => openLink(safe)}
    >
      <Text>{label}</Text>
      <Icon icon={ArrowUpRight} size={16} tone={variant === "default" ? "onTint" : "label"} />
    </Button>
  );
};

export const MdxSuggestions = ({ token }: MdxBlockProps) => {
  const send = useAgentMarkdownSend();
  const disabled = send === undefined || !send.canSend;
  const labels = mdxChildren(token, "Suggestion").flatMap(
    ({ attributes }) => stringAttr(attributes.label) ?? [],
  );

  return (
    <View className="flex-row flex-wrap gap-2">
      {labels.map((label, index) => (
        <Pressable
          // biome-ignore lint/suspicious/noArrayIndexKey: parsed MDX children have no stable identity
          key={index}
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={guardMenuPress(() => send?.sendText(label))}
          className={cn(
            "min-h-9 justify-center rounded-full border border-border px-4 py-1.5 active:bg-muted",
            disabled && "opacity-50",
          )}
        >
          <Text className="font-medium text-subhead">{label}</Text>
        </Pressable>
      ))}
    </View>
  );
};

export const MdxPreview = ({ token }: MdxBlockProps) => {
  const openLink = useOpenAgentLink();
  const url = safeAgentLink(stringAttr(token.attributes.url) ?? "");
  if (url === null) return null;

  return (
    <ContentCard
      title={stringAttr(token.attributes.name) ?? m.agents_mdx_preview_default_name()}
      subtitle={new URL(url).host}
      leading={<Icon icon={Globe} size={20} tone="secondary" />}
      onPress={() => openLink(url)}
      accessibilityRole="link"
    />
  );
};
