import type { LucideIcon } from "lucide-react-native";
import type { MdxBlockProps } from "./types";
import { cn, Text } from "@reintersect/ui-react-native";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react-native";
import { View } from "react-native";
import { Icon, type IconTone } from "@/components/native/Icon";
import { enumAttr, mdxChildren, stringAttr } from "./attrs";

const CALLOUT_VARIANTS = ["info", "success", "warning", "danger"] as const;

type CalloutVariant = (typeof CALLOUT_VARIANTS)[number];

interface CalloutStyle {
  border: string;
  icon: LucideIcon;
  tone: IconTone;
  color?: string;
}

const CALLOUT_STYLES: Readonly<Record<CalloutVariant, CalloutStyle>> = {
  info: { border: "border-border", icon: Info, tone: "secondary" },
  success: { border: "border-emerald-500/40", icon: CircleCheck, tone: "label", color: "#10b981" },
  warning: { border: "border-amber-500/40", icon: TriangleAlert, tone: "label", color: "#f59e0b" },
  danger: { border: "border-destructive/50", icon: CircleAlert, tone: "destructive" },
};

export const MdxCallout = ({ token, renderBlocks }: MdxBlockProps) => {
  const variant = enumAttr({
    values: CALLOUT_VARIANTS,
    value: token.attributes.variant,
    fallback: "info",
  });
  const title = stringAttr(token.attributes.title);
  const style = CALLOUT_STYLES[variant];

  return (
    <View
      accessibilityRole={variant === "danger" ? "alert" : undefined}
      className={cn("flex-row gap-2.5 rounded-xl border p-3.5", style.border)}
    >
      <View className="h-[22px] justify-center">
        <Icon icon={style.icon} size={16} tone={style.tone} color={style.color} />
      </View>
      <View className="min-w-0 flex-1 gap-1">
        {title ? <Text className="font-medium">{title}</Text> : null}
        {renderBlocks(token.tokens)}
      </View>
    </View>
  );
};

export const MdxCard = ({ token, renderBlocks }: MdxBlockProps) => {
  const title = stringAttr(token.attributes.title);
  const description = stringAttr(token.attributes.description);

  return (
    <View className="gap-2.5 rounded-xl border border-border p-4">
      {title !== undefined || description !== undefined ? (
        <View className="gap-1">
          {title ? <Text className="font-semibold">{title}</Text> : null}
          {description ? (
            <Text className="text-muted-foreground text-subhead">{description}</Text>
          ) : null}
        </View>
      ) : null}
      {token.tokens.length > 0 ? renderBlocks(token.tokens) : null}
    </View>
  );
};

export const MdxCta = ({ token, renderBlocks }: MdxBlockProps) => {
  const title = stringAttr(token.attributes.title);

  return (
    <View className="gap-2 rounded-xl border border-foreground/15 bg-muted/50 p-4">
      {title ? <Text className="font-semibold">{title}</Text> : null}
      {renderBlocks(token.tokens)}
    </View>
  );
};

export const MdxComparison = ({ token, renderBlocks }: MdxBlockProps) => (
  <View className="gap-3">
    {mdxChildren(token, "Card").map((card, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: parsed MDX children have no stable identity
      <MdxCard key={index} token={card} renderBlocks={renderBlocks} />
    ))}
  </View>
);
