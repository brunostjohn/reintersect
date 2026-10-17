import type { QueryResultType } from "@reintersect/database/zero";
import type { FilePreviewKind } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { cn, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useQuery } from "@tanstack/react-query";
import { Effect, Match } from "effect";
import { Stack } from "expo-router";
import { FileQuestionMark } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { EmptyState } from "@/components/EmptyState";
import {
  PRESENCE_SLOW_MS,
  presenceFadeIn,
  presenceFadeOut,
} from "@/components/native/presenceMotion";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { FilePagesViewer } from "./FilePagesViewer";
import { FileSummary } from "./FileSummary";
import { FileToolbar } from "./FileToolbar";
import { filePreviewKind } from "./fileKind";
import { PdfDocument } from "./PdfDocument";
import { useFileActions } from "./useFileActions";

type FileMetadata = QueryResultType<typeof queries.files.byId>;

const PDF_MIME = "application/pdf";
const FILL = { flex: 1 };

const BACKGROUND: Record<FilePreviewKind, string> = {
  image: "bg-background",
  pages: "bg-grouped",
  other: "bg-background",
};

const backgroundOf = (kind: FilePreviewKind, immersive: boolean) =>
  immersive && kind === "image" ? "bg-black" : BACKGROUND[kind];

const getFile = (id: string) =>
  Effect.flatMap(APIClient, (client) => client.Files.download({ path: { id }, urlParams: {} }));

const positiveInteger = (value: string | undefined) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
};

const agentConversationOf = (metadata: FileMetadata) =>
  metadata?.agentConversationId ??
  metadata?.agentConversationAttachment?.userMessage?.conversationId ??
  metadata?.agentConversationAttachment?.assistantMessage?.conversationId ??
  null;

interface FileLoadStateProps {
  failed: boolean;
  onRetry: () => void;
}

const FileLoadState = ({ failed, onRetry }: FileLoadStateProps) =>
  failed ? (
    <View className="flex-1 justify-center">
      <EmptyState
        icon={FileQuestionMark}
        message={m.mobile_file_unavailable()}
        size="compact"
        action={{ label: m.common_actions_retry(), onPress: onRetry }}
      />
    </View>
  ) : (
    <View className="flex-1 items-center justify-center gap-3">
      <ActivityIndicator />
      <Text className="text-muted-foreground text-subhead">{m.mobile_file_loading()}</Text>
    </View>
  );

export interface FileViewerProps {
  id: string;
  requestedPage?: string;
  requestedSize?: string;
}

export const FileViewer = ({ id, requestedPage, requestedSize }: FileViewerProps) => {
  const [chromeHidden, setChromeHidden] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const file = useQuery({
    queryKey: ["fileReader", id],
    queryFn: ({ signal }) => ReintersectClientRuntime.runPromise(getFile(id), { signal }),
    staleTime: 60_000,
  });
  const [metadata] = useZeroQuery(queries.files.byId({ id }));
  const reduceMotion = useReducedMotion();
  const { data } = file;
  const [loadedAtOpen] = useState(data !== undefined);
  const fileName = file.data?.fileName ?? metadata?.fileName;
  const mimeType = file.data?.mimeType ?? metadata?.mimeType;
  const kind = previewFailed ? "other" : filePreviewKind(mimeType ?? "");
  const view = kind === "pages" && file.data?.mimeType === PDF_MIME ? "pdf" : kind;
  const immersive = chromeHidden && kind !== "other";
  const actions = useFileActions({ id, url: file.data?.url, fileName });

  return (
    <View className={cn("flex-1", backgroundOf(kind, immersive))}>
      <Stack.Screen
        options={{
          headerShown: !immersive,
          statusBarAnimation: "fade",
          statusBarHidden: immersive,
          title: mimeType !== undefined && kind === "other" ? "" : (fileName ?? ""),
        }}
      />
      <FileToolbar
        ready={file.data !== undefined}
        actions={actions}
        agentConversationId={agentConversationOf(metadata)}
      />
      {data === undefined ? (
        <Animated.View key="loading" style={FILL} exiting={presenceFadeOut(reduceMotion)}>
          <FileLoadState failed={file.isError} onRetry={() => void file.refetch()} />
        </Animated.View>
      ) : (
        <Animated.View
          key="file"
          style={FILL}
          entering={loadedAtOpen ? undefined : presenceFadeIn(reduceMotion, PRESENCE_SLOW_MS)}
        >
          {Match.value(view).pipe(
            Match.when("pdf", () => (
              <PdfDocument uri={data.url} onFailed={() => setPreviewFailed(true)} />
            )),
            Match.when("other", () => (
              <FileSummary
                fileName={data.fileName}
                mimeType={data.mimeType}
                size={metadata?.fileSize ?? positiveInteger(requestedSize)}
                previewFailed={previewFailed}
                actions={actions}
              />
            )),
            Match.orElse(() => (
              <FilePagesViewer
                id={id}
                paged={view === "pages"}
                initialPage={positiveInteger(requestedPage) ?? 1}
                pageCount={metadata?.pageCount ?? undefined}
                chromeHidden={chromeHidden}
                onToggleChrome={() => setChromeHidden((hidden) => !hidden)}
                onPreviewFailed={() => setPreviewFailed(true)}
              />
            )),
          )}
        </Animated.View>
      )}
    </View>
  );
};
