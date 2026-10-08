import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { View } from "react-native";
import { useChatImportFlags } from "@/components/chatArchive/useChatImportFlags";
import { chatImportWorkingView, describeChatImport } from "@/components/home/chatImportStage";
import { OrgLogo } from "@/components/OrgLogo";

interface ImportProgressProps {
  label: string;
  value: number;
}

const ImportProgress = ({ label, value }: ImportProgressProps) => {
  const percent = Math.round(Math.min(Math.max(value, 0), 1) * 100);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ max: 100, min: 0, now: percent }}
      className="h-1 overflow-hidden rounded-full bg-tertiary"
    >
      <View className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
    </View>
  );
};

export const HomeChatImport = () => {
  const flags = useChatImportFlags();
  const [row] = useQuery(flags.any && queries.chatImports.current({}));
  const view = chatImportWorkingView(row);

  if (!(row && view)) return null;

  const { title, line, archived, progress } = describeChatImport(view, Date.now());

  return (
    <View
      testID="homeChatImport"
      accessibilityLiveRegion="polite"
      className="mx-4 mt-3 gap-2 rounded-[22px] bg-muted p-4"
      style={{ borderCurve: "continuous" }}
    >
      <View className="flex-row items-center gap-2.5">
        <OrgLogo
          id={row.sourceWorkspaceId ?? undefined}
          name={row.sourceWorkspaceName ?? undefined}
          uri={row.sourceWorkspaceIconUrl ?? undefined}
        />
        <Text accessibilityRole="header" numberOfLines={2} className="flex-1 text-headline">
          {title}
        </Text>
      </View>
      {line === null ? null : (
        <Text className="text-muted-foreground text-subhead tabular-nums">{line}</Text>
      )}
      {progress === null ? null : <ImportProgress label={progress.label} value={progress.value} />}
      {archived === null ? null : (
        <Text className="text-footnote text-muted-foreground tabular-nums">{archived}</Text>
      )}
    </View>
  );
};
