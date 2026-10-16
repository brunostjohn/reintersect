import type { ButtonRole, ButtonSize } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ButtonProps } from "@reintersect/ui/components/Button";
import type { IntegrationBlockMode } from "#svelte/nodes/blockUi/context/index.ts";
import { cn } from "@reintersect/ui/utils";
import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";

export const STATIC_MODE: IntegrationBlockMode = { kind: "static" };

export const BLOCK_UI_BUTTON_VARIANT = {
  primary: "default",
  secondary: "outline",
  accessory: "ghost",
  destructive: "outline",
} as const satisfies { readonly [Role in ButtonRole]: NonNullable<ButtonProps["variant"]> };

const ROLE_CLASS: { readonly [Role in ButtonRole]: string } = {
  primary: "",
  secondary:
    "border-[color:var(--thread-edge,hsl(var(--border)))] bg-transparent text-foreground hover:bg-foreground/[0.05] hover:text-foreground",
  accessory: "-ms-2 px-2 text-foreground/80 hover:bg-foreground/[0.06] hover:text-foreground",
  destructive:
    "border-destructive/40 bg-transparent text-tone-danger hover:bg-destructive/[0.08] hover:text-tone-danger",
};

const SIZE_CLASS: { readonly [Size in ButtonSize]: string } = {
  md: "min-h-8 gap-1.5 px-3 text-[13px] leading-[1.3] [@media(pointer:coarse)]:min-h-10",
  sm: "min-h-7 gap-1 px-2.5 text-xs leading-[1.3] [@media(pointer:coarse)]:min-h-9",
};

const ICON_ONLY_CLASS: { readonly [Size in ButtonSize]: string } = {
  md: "w-8 min-w-8 px-0 [@media(pointer:coarse)]:min-w-10",
  sm: "w-7 min-w-7 px-0 [@media(pointer:coarse)]:min-w-9",
};

export interface BlockUiButtonClassOptions {
  readonly role: ButtonRole;
  readonly size: ButtonSize;
  readonly iconOnly: boolean;
}

export const blockUiButtonClass = ({ role, size, iconOnly }: BlockUiButtonClassOptions) =>
  cn(
    "h-auto max-w-full shrink-0 whitespace-normal py-1 text-left [&_svg]:size-3.5",
    SIZE_CLASS[size],
    ROLE_CLASS[role],
    iconOnly && ICON_ONLY_CLASS[size],
    "aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
  );

export const BLOCK_UI_ZONE_STRETCH_CLASS = "w-full justify-center @[280px]:w-auto";

export const BLOCK_UI_FIELD_CLASS = "flex min-w-0 flex-col gap-1.5";

export const BLOCK_UI_LABEL_CLASS = cn(BLOCK_UI_TYPE.label, "text-foreground");

export const BLOCK_UI_HINT_CLASS = cn("m-0", BLOCK_UI_TYPE.meta);

export const BLOCK_UI_ERROR_CLASS =
  "m-0 flex items-start gap-1.5 text-xs leading-[1.4] text-tone-danger";

export const BLOCK_UI_CONTROL_CLASS =
  "min-h-8 w-full min-w-0 rounded-md border border-input bg-transparent px-2.5 py-1 text-[13px] ring-offset-0 placeholder:text-tone-neutral focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive [@media(pointer:coarse)]:min-h-10 [@media(pointer:coarse)]:text-base";
