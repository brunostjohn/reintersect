import type { PreviewRowView } from "@/lib/agents/previews/previewStatus";
import { cn } from "@reintersect/ui-react-native";
import { View } from "react-native";
import {
  PREVIEW_DOT_CLASS,
  previewPresentation,
  previewTone,
} from "@/lib/agents/previews/previewStatus";

export const PreviewDot = ({ row }: { readonly row: PreviewRowView | undefined }) => (
  <View
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    className={cn(
      "size-1.5 rounded-full",
      PREVIEW_DOT_CLASS[previewTone(previewPresentation({ row, loading: false }))],
    )}
  />
);
