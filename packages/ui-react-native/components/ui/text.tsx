import * as Slot from "@rn-primitives/slot";
import * as React from "react";
import { Platform, Text as RNText } from "react-native";
import { cn } from "#lib/utils.ts";

const TEXT_BASE = cn(
  "font-sans text-foreground text-body",
  Platform.select({ web: "select-text" }),
);

const TextClassContext = React.createContext<string | undefined>(undefined);

function Text({
  className,
  asChild = false,
  ...props
}: React.ComponentProps<typeof RNText> &
  React.RefAttributes<RNText> & {
    asChild?: boolean;
  }) {
  const textClass = React.useContext(TextClassContext);
  const Component = asChild ? Slot.Text : RNText;
  return (
    <Component
      className={cn(TEXT_BASE, textClass, className)}
      lineBreakStrategyIOS="push-out"
      {...props}
    />
  );
}

export { Text, TextClassContext, TextClassContext as ClassContext };
