import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";

export interface UploadFailedHintProps {
  readonly visible: boolean;
  readonly className?: string;
}

export const UploadFailedHint = ({ visible, className }: UploadFailedHintProps) =>
  visible ? (
    <Text accessibilityRole="alert" className={cn("text-destructive text-footnote", className)}>
      {m.mobile_uploads_failed_hint()}
    </Text>
  ) : null;
