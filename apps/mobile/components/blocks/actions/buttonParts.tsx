import type { IconName } from "@reintersect/tiptap/isomorphic/blockUi";
import type {
  ButtonPresentation,
  ButtonRole,
  ButtonSize,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import type { THEME } from "@/lib/theme";
import { cn } from "@reintersect/ui-react-native";
import { Check, ChevronDown, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from "react-native-reanimated";
import { BlockIcon } from "@/components/blocks/core/BlockIcon";
import { BlockLabel, BlockTooltip } from "@/components/blocks/core/BlockLabel";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";

export type CopyFlash = "idle" | "copied" | "failed";

const COPY_FLASH_MS = 1500;

const CHEVRON_TURN_MS = 200;

const ROLE_CLASS = {
  primary: "bg-primary",
  secondary: "border border-border",
  accessory: "active:bg-foreground/[0.06]",
  destructive: "border border-destructive/40",
} as const satisfies { readonly [Role in ButtonRole]: string };

const ROLE_TEXT_CLASS = {
  primary: "text-primary-foreground",
  secondary: "text-foreground",
  accessory: "text-foreground/80",
  destructive: "text-tone-danger",
} as const satisfies { readonly [Role in ButtonRole]: string };

const ROLE_COLOR_TOKEN = {
  primary: "primaryForeground",
  secondary: "foreground",
  accessory: "foreground",
  destructive: "toneDangerInk",
} as const satisfies { readonly [Role in ButtonRole]: keyof (typeof THEME)["light"] };

const SIZE_CLASS = {
  md: "min-h-10 gap-1.5 px-3 py-1",
  sm: "min-h-9 gap-1 px-2.5 py-1",
} as const satisfies { readonly [Size in ButtonSize]: string };

const ICON_ONLY_CLASS = {
  md: "w-10 min-w-10 shrink-0 px-0",
  sm: "w-9 min-w-9 shrink-0 px-0",
} as const satisfies { readonly [Size in ButtonSize]: string };

const SIZE_TEXT_CLASS = {
  md: "text-[13px] leading-[18px]",
  sm: "text-xs leading-4",
} as const satisfies { readonly [Size in ButtonSize]: string };

export interface BlockButtonClassOptions {
  readonly presentation: ButtonPresentation;
  readonly iconOnly: boolean;
  readonly stretch: boolean;
  readonly blocked: boolean;
}

export const blockButtonClass = ({
  presentation,
  iconOnly,
  stretch,
  blocked,
}: BlockButtonClassOptions) =>
  cn(
    "max-w-full flex-row items-center justify-center rounded-md active:opacity-70",
    SIZE_CLASS[presentation.size],
    ROLE_CLASS[presentation.role],
    iconOnly && ICON_ONLY_CLASS[presentation.size],
    stretch && !iconOnly && "w-full",
    blocked && "opacity-50",
  );

export const useButtonColor = (role: ButtonRole) => useTheme()[ROLE_COLOR_TOKEN[role]];

export const useCopyFlash = () => {
  const [flash, setFlash] = useState<CopyFlash>("idle");

  useEffect(() => {
    if (flash === "idle") return;

    const timer = setTimeout(() => setFlash("idle"), COPY_FLASH_MS);

    return () => clearTimeout(timer);
  }, [flash]);

  return [flash, setFlash] as const;
};

export interface ButtonGlyphProps {
  readonly working: boolean;
  readonly flash?: CopyFlash;
  readonly icon?: IconName;
  readonly color: string;
}

export const ButtonGlyph = ({ working, flash = "idle", icon, color }: ButtonGlyphProps) => {
  if (working) return <ActivityIndicator size="small" color={color} />;
  if (flash === "copied") return <Icon icon={Check} size={14} color={color} />;
  if (flash === "failed") return <Icon icon={X} size={14} color={color} />;

  return icon ? <BlockIcon name={icon} size={14} color={color} /> : null;
};

const ToggleChevron = ({ open, color }: { open: boolean; color: string }) => {
  const reduceMotion = useReducedMotion();
  const style = useAnimatedStyle(() => ({
    transform: [
      {
        rotate: withTiming(open ? "180deg" : "0deg", {
          duration: reduceMotion ? 0 : CHEVRON_TURN_MS,
        }),
      },
    ],
  }));

  return (
    <Animated.View style={style}>
      <Icon icon={ChevronDown} size={14} color={color} />
    </Animated.View>
  );
};

export interface ButtonFaceProps {
  readonly label: string;
  readonly icon?: IconName;
  readonly iconOnly: boolean;
  readonly presentation: ButtonPresentation;
  readonly working: boolean;
  readonly flash: CopyFlash;
  readonly trailing?: "toggle" | "menu";
  readonly expanded?: boolean;
}

export const ButtonFace = ({
  label,
  icon,
  iconOnly,
  presentation,
  working,
  flash,
  trailing,
  expanded,
}: ButtonFaceProps) => {
  const color = useButtonColor(presentation.role);
  const glyph = <ButtonGlyph working={working} flash={flash} icon={icon} color={color} />;

  return (
    <>
      {iconOnly ? <BlockTooltip text={label}>{glyph}</BlockTooltip> : glyph}
      {iconOnly ? null : (
        <BlockLabel
          labelRole="action"
          text={label}
          className={cn(
            "text-center font-medium",
            SIZE_TEXT_CLASS[presentation.size],
            ROLE_TEXT_CLASS[presentation.role],
          )}
        />
      )}
      {trailing === "toggle" && !iconOnly ? (
        <ToggleChevron open={expanded === true} color={color} />
      ) : null}
      {trailing === "menu" ? <Icon icon={ChevronDown} size={14} color={color} /> : null}
    </>
  );
};
