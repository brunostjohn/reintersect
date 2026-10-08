import type { MdxBlockProps, MdxToken, RenderBlocks } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { boolAttr, mdxChildren, stringAttr } from "./attrs";

interface DisclosureProps {
  token: MdxToken;
  renderBlocks: RenderBlocks;
  grouped?: boolean;
}

const Disclosure = ({ token, renderBlocks, grouped = false }: DisclosureProps) => {
  const [open, setOpen] = useState(boolAttr(token.attributes.open));
  const title = stringAttr(token.attributes.title) ?? m.agents_mdx_details_default_title();

  return (
    <View className={cn(!grouped && "rounded-xl border border-border")}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((current) => !current)}
        className="min-h-11 flex-row items-center gap-2 px-3 py-2.5 active:opacity-60"
      >
        <View style={{ transform: [{ rotate: open ? "90deg" : "0deg" }] }}>
          <Icon icon={ChevronRight} size={16} tone="secondary" />
        </View>
        <Text className="min-w-0 flex-1 font-medium">{title}</Text>
      </Pressable>
      {open ? <View className="pr-3 pb-3 pl-9">{renderBlocks(token.tokens)}</View> : null}
    </View>
  );
};

export const MdxDetails = ({ token, renderBlocks }: MdxBlockProps) => (
  <Disclosure token={token} renderBlocks={renderBlocks} />
);

export const MdxFaq = ({ token, renderBlocks }: MdxBlockProps) => (
  <View className="overflow-hidden rounded-xl border border-border">
    {mdxChildren(token, "Details").map((entry, index) => (
      <View
        // biome-ignore lint/suspicious/noArrayIndexKey: parsed MDX children have no stable identity
        key={index}
        className={cn(index > 0 && "border-border border-t")}
      >
        <Disclosure token={entry} renderBlocks={renderBlocks} grouped />
      </View>
    ))}
  </View>
);
