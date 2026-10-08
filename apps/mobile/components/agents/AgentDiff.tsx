import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ScrollView, View } from "react-native";

interface FileChange {
  path: string;
  status: "created" | "modified" | "deleted" | "renamed";
  patch: string;
  binary: boolean;
  additions: number;
  deletions: number;
}

interface AgentDiffProps {
  changes: readonly FileChange[];
  summary?: string;
}

const DIFF_LINE_TONES: Record<string, string> = {
  "+": "font-mono text-caption1 text-emerald-600",
  "-": "font-mono text-caption1 text-destructive",
};

const statusLabel = (status: FileChange["status"]) => {
  switch (status) {
    case "created":
      return m.agents_activity_file_created();
    case "modified":
      return m.agents_activity_file_edited();
    case "deleted":
      return m.agents_activity_file_deleted();
    case "renamed":
      return m.agents_activity_file_renamed();
  }
};

export const AgentDiff = ({ changes, summary }: AgentDiffProps) => (
  <View className="gap-2">
    {summary ? <Text className="text-subhead">{summary}</Text> : null}
    {changes.map((change) => (
      <View key={`${change.status}-${change.path}`} className="overflow-hidden rounded-xl bg-muted">
        <View className="flex-row flex-wrap items-center gap-2 px-3 pt-2.5 pb-1">
          <Text className="min-w-0 flex-1 font-medium text-footnote">{change.path}</Text>
          <Text className="text-caption1 text-muted-foreground">{statusLabel(change.status)}</Text>
          <Text className="text-caption1 text-emerald-600 tabular-nums">+{change.additions}</Text>
          <Text className="text-caption1 text-destructive tabular-nums">−{change.deletions}</Text>
        </View>
        {change.binary ? (
          <Text className="p-3 text-footnote text-muted-foreground">
            {m.agents_activity_file_binary_no_diff()}
          </Text>
        ) : (
          <ScrollView horizontal contentContainerClassName="p-3">
            <View>
              {change.patch.split("\n").map((line, index) => (
                <Text
                  // biome-ignore lint/suspicious/noArrayIndexKey: rendered patch lines have no stable identity
                  key={index}
                  className={
                    DIFF_LINE_TONES[line.charAt(0)] ??
                    "font-mono text-caption1 text-muted-foreground"
                  }
                >
                  {line || " "}
                </Text>
              ))}
            </View>
          </ScrollView>
        )}
      </View>
    ))}
  </View>
);
