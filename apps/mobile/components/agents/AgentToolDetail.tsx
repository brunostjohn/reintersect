import type { ReactNode } from "react";
import { webSearchCallSources } from "@reintersect/background-jobs/ai";
import { m } from "@reintersect/copy/messages";
import { untrustedContentText } from "@reintersect/database/agentTranscript";
import { CONNECTOR_TOOL_NAMES } from "@reintersect/effect/schema/connectorTools";
import { Text } from "@reintersect/ui-react-native";
import { Array as Arr, Option, Schema } from "effect";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";
import { AgentAppObjectMark } from "@/components/agents/AgentAppObjectMark";
import { AgentDiff } from "@/components/agents/AgentDiff";
import { safeAgentLink, useOpenAgentLink } from "@/components/agents/AgentLink";
import { AgentMarkdown } from "@/components/agents/AgentMarkdown";
import { AgentTodoList } from "@/components/agents/AgentTodoList";
import {
  AgentToolGenericDetail,
  hasGenericToolDetail,
} from "@/components/agents/AgentToolGenericDetail";
import {
  Asset,
  AssetInput,
  AssetResults,
  Changes,
  Command,
  Commit,
  decoded,
  Files,
  Previews,
  Progress,
  PullRequest,
  Reason,
  SearchResult,
  SearchResults,
  Summary,
  Todos,
} from "@/components/agents/AgentToolOutputSchemas";
import { toolPartName } from "@/components/agents/agentActivityMeta";
import { SearchConnectorDetail } from "@/components/agents/connectors/AgentSearchConnector";
import { hasCodingLabel } from "@/lib/agents/codingLabels";
import { codingTodosOf } from "@/lib/agents/codingTodoLabels";
import { toolSearchViewOf } from "@/lib/agents/connectorSearch";

export interface AgentActivityPart {
  type: string;
  state: string;
  preliminary?: boolean;
  toolName?: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  stopped?: boolean;
}

const DETAIL_ROW = "min-h-11 justify-center rounded-xl bg-muted px-3 py-2.5 active:opacity-60";

export const useAgentToolDetail = (part: AgentActivityPart): ReactNode => {
  const router = useRouter();
  const openLink = useOpenAgentLink();
  const name = toolPartName(part);
  const errored = part.state === "output-error";
  const denied = part.state === "output-denied";
  const openFile = (id: string, page?: number) =>
    router.push({
      pathname: "/file/[id]",
      params: { id, ...(page !== undefined ? { page: String(page) } : {}) },
    });
  const openVideo = (id: string, timeMs?: number) =>
    router.push({
      pathname: "/video/[id]",
      params: { id, ...(timeMs !== undefined ? { timeMs: String(timeMs) } : {}) },
    });
  const link = (url: string, label: string, subtitle?: string, mark?: ReactNode) => {
    const safe = safeAgentLink(url);
    return (
      <Pressable
        accessibilityRole="link"
        accessibilityState={{ disabled: !safe }}
        onPress={safe ? () => openLink(safe) : undefined}
        className={DETAIL_ROW}
      >
        {mark ? (
          <View className="flex-row items-center gap-2">
            {mark}
            <Text numberOfLines={2} className="flex-1 font-medium text-foreground text-subhead">
              {label}
            </Text>
          </View>
        ) : (
          <Text numberOfLines={2} className="font-medium text-foreground text-subhead">
            {label}
          </Text>
        )}
        {subtitle ? (
          <Text numberOfLines={2} className="text-footnote text-muted-foreground">
            {subtitle}
          </Text>
        ) : null}
      </Pressable>
    );
  };

  const renderDetail = () => {
    if (errored)
      return (
        <Text className="text-destructive text-subhead">
          {part.errorText || m.common_status_failed()}
        </Text>
      );
    if (denied)
      return (
        <Text className="text-muted-foreground text-subhead">
          {part.errorText || m.mobile_agent_approval_denied()}
        </Text>
      );
    if (name === "ReportProgress") {
      const progress = decoded(Progress, part.input);
      return progress ? <AgentMarkdown content={progress.update} /> : null;
    }
    if (name === "TaskComplete") {
      const summary = decoded(Summary, part.input);
      return summary ? <Text className="text-subhead">{summary.summary}</Text> : null;
    }
    if (name === "TaskFailed") {
      const reason = decoded(Reason, part.input);
      return reason ? <Text className="text-destructive text-subhead">{reason.reason}</Text> : null;
    }
    if (part.state !== "output-available") return null;
    switch (name) {
      case "GitDiff":
      case "EditFile":
      case "WriteFile":
      case "CreateFile":
      case "DeleteFile": {
        const changes = decoded(Changes, part.output);
        return changes ? <AgentDiff changes={changes.changes} summary={changes.summary} /> : null;
      }
      case "PublishFiles": {
        const files = decoded(Files, part.output);
        return files
          ? files.files.map((file) => (
              <Pressable
                key={file.attachmentId}
                accessibilityRole="button"
                onPress={() => openFile(file.attachmentId)}
                className={DETAIL_ROW}
              >
                <Text className="font-medium text-subhead">{file.fileName}</Text>
              </Pressable>
            ))
          : null;
      }
      case "CommitChanges": {
        const commit = decoded(Commit, part.output);
        return commit ? (
          <View className="gap-1">
            <Text className="font-medium text-subhead">{commit.message}</Text>
            <Text className="font-mono text-footnote text-muted-foreground">
              {commit.sha.slice(0, 12)}
            </Text>
            <Text className="text-footnote text-muted-foreground">
              {m.agents_activity_commit_files_changed({ count: commit.filesChanged })}
            </Text>
            {commit.files.map((file) => (
              <Text key={file.path} className="font-mono text-caption1 text-muted-foreground">
                {file.path}
              </Text>
            ))}
          </View>
        ) : null;
      }
      case "SubmitDraftPullRequest":
      case "CheckPullRequest": {
        const wrapper = Schema.Struct({ pullRequest: PullRequest });
        const result =
          decoded(PullRequest, part.output) ?? decoded(wrapper, part.output)?.pullRequest;
        return result
          ? link(result.url, result.title, `${result.repository} #${result.number}`)
          : null;
      }
      case "StartPreview":
      case "ListPreviews": {
        const previews = decoded(Previews, part.output);
        return previews
          ? previews.previews.map((preview) => (
              <View key={preview.previewId}>
                {link(preview.url, preview.name ?? preview.url, preview.status)}
              </View>
            ))
          : null;
      }
      case "ViewAsset": {
        const asset = decoded(Asset, part.output);
        const input = decoded(AssetInput, part.input);
        return asset ? (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              asset.mediaCategory === "video"
                ? openVideo(asset.assetId)
                : openFile(asset.assetId, input?.page)
            }
            className={DETAIL_ROW}
          >
            <Text className="font-medium text-subhead">{asset.fileName}</Text>
            {asset.summary ? (
              <Text className="text-footnote text-muted-foreground">{asset.summary}</Text>
            ) : null}
          </Pressable>
        ) : null;
      }
      case "FindInAsset": {
        const input = decoded(AssetInput, part.input);
        const results = decoded(AssetResults, part.output);
        return input && results
          ? results.results.map((result, index) => (
              <Pressable
                // biome-ignore lint/suspicious/noArrayIndexKey: ranked search results can repeat the same numbered segment
                key={`${result.number}-${index}`}
                accessibilityRole="button"
                onPress={() =>
                  result.kind === "segment"
                    ? openVideo(input.assetId, result.startMs)
                    : openFile(input.assetId, result.number)
                }
                className={DETAIL_ROW}
              >
                <Text className="font-medium text-subhead">{result.label}</Text>
                <Text className="text-footnote text-muted-foreground">{result.excerpt}</Text>
              </Pressable>
            ))
          : null;
      }
      case "TodoWrite":
        return <AgentTodoList todos={codingTodosOf(part) ?? []} />;
      case "SetTodos": {
        const todos = decoded(Todos, part.output);
        return todos?.todos ? (
          <View className="gap-1">
            {todos.todos.map((todo) => (
              <Text key={todo.id} className="text-subhead">
                {todo.status === "completed" ? "✓" : "○"} {todo.title}
              </Text>
            ))}
          </View>
        ) : null;
      }
      case "SearchReintersect": {
        const search = decoded(SearchResults, part.output);
        const results = Arr.filterMap(search?.results ?? [], (result) =>
          Schema.decodeUnknownOption(SearchResult)(result),
        );
        return search
          ? results.map((result, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: search results can repeat the same source URL
              <View key={`${result.kind}-${result.url}-${index}`}>
                {result.kind === "appObject"
                  ? link(
                      result.url,
                      untrustedContentText(result.title),
                      untrustedContentText(result.subtitle ?? result.excerpt) || undefined,
                      <AgentAppObjectMark appId={result.appId} appName={result.appName} />,
                    )
                  : link(
                      result.url,
                      result.title ?? result.name ?? result.fileName ?? result.url,
                      result.excerpt,
                    )}
              </View>
            ))
          : null;
      }
      case CONNECTOR_TOOL_NAMES.COMPOSIO_SEARCH_TOOLS:
        return Option.match(toolSearchViewOf(part.output), {
          onNone: () => null,
          onSome: (view) => <SearchConnectorDetail view={view} />,
        });
      case CONNECTOR_TOOL_NAMES.COMPOSIO_MULTI_EXECUTE_TOOL: {
        const calls = webSearchCallSources(part);
        return calls.length > 0
          ? calls
              .flatMap((call) => call.sources)
              .map((source) => (
                <View key={source.url}>
                  {link(source.url, source.title ?? source.hostname, source.hostname)}
                </View>
              ))
          : null;
      }
      case "RunCommand":
      case "StartCommand":
      case "RunCode": {
        const command = decoded(Command, part.output);
        return command ? (
          <View className="gap-2">
            <Text className="font-mono text-footnote">{command.command}</Text>
            <Text className="text-caption1 text-muted-foreground">
              {command.status}
              {command.exitCode !== undefined ? ` · ${command.exitCode}` : ""}
            </Text>
            {command.output || command.head || command.tail || command.diagnostic ? (
              <ScrollView
                horizontal
                className="rounded-xl bg-muted"
                contentContainerClassName="p-3"
              >
                <Text className="font-mono text-caption1">
                  {[command.output, command.head, command.tail, command.diagnostic]
                    .filter(Boolean)
                    .join("\n")}
                </Text>
              </ScrollView>
            ) : null}
          </View>
        ) : null;
      }
      default:
        return null;
    }
  };

  const detail = renderDetail();
  const settled = part.state === "output-available";
  const missing = detail === null || (Arr.isArray(detail) && detail.length === 0);
  const fallback =
    settled &&
    missing &&
    !hasCodingLabel(part) &&
    hasGenericToolDetail({ input: part.input, output: part.output }) ? (
      <AgentToolGenericDetail input={part.input} output={part.output} />
    ) : null;

  return fallback ?? detail;
};
