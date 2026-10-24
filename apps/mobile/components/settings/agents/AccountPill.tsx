import { cn, Text } from "@reintersect/ui-react-native";

export const NEUTRAL_PILL = "border border-border text-muted-foreground";

export const WARNING_PILL =
  "bg-amber-500/10 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300";

export const CRITICAL_PILL =
  "bg-destructive/10 text-red-700 dark:bg-destructive/20 dark:text-red-400";

export const SHARED_PILL = "bg-muted text-foreground";

export interface AccountPillProps {
  label: string;
  className: string;
}

export const AccountPill = ({ label, className }: AccountPillProps) => (
  <Text
    className={cn(
      "overflow-hidden rounded-full px-1.5 py-0.5 font-medium text-[11px] leading-4",
      className,
    )}
  >
    {label}
  </Text>
);
