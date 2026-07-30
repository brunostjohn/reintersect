import type { LucideIcon } from "lucide-react-native";
import * as React from "react";
import { View, type ViewProps } from "react-native";
import { Icon } from "#components/ui/icon.tsx";
import { Text, TextClassContext } from "#components/ui/text.tsx";
import { cn } from "#lib/utils.ts";

interface AlertRootProps extends ViewProps, React.RefAttributes<View> {
  icon: LucideIcon;
  variant?: "default" | "destructive";
  iconClassName?: string;
}

function Root({ className, variant, children, icon, iconClassName, ...props }: AlertRootProps) {
  return (
    <TextClassContext.Provider
      value={cn(
        "text-sm text-foreground",
        variant === "destructive" && "text-destructive",
        className,
      )}
    >
      <View
        role="alert"
        className={cn(
          "bg-card border-border relative w-full rounded-lg border px-4 pb-2 pt-3.5",
          className,
        )}
        {...props}
      >
        <View className="absolute left-3.5 top-3">
          <Icon
            as={icon}
            className={cn("size-4", variant === "destructive" && "text-destructive", iconClassName)}
          />
        </View>
        {children}
      </View>
    </TextClassContext.Provider>
  );
}

function Title({
  className,
  ...props
}: React.ComponentProps<typeof Text> & React.RefAttributes<Text>) {
  return (
    <Text
      className={cn("mb-1 ml-0.5 min-h-4 pl-6 font-medium leading-none tracking-tight", className)}
      {...props}
    />
  );
}

function Description({
  className,
  ...props
}: React.ComponentProps<typeof Text> & React.RefAttributes<Text>) {
  const textClass = React.useContext(TextClassContext);
  return (
    <Text
      className={cn(
        "text-muted-foreground ml-0.5 pb-1.5 pl-6 text-sm leading-relaxed",
        textClass?.includes("text-destructive") && "text-destructive/90",
        className,
      )}
      {...props}
    />
  );
}

export { Description, Root, Title };
