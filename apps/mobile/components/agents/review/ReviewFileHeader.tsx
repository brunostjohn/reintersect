import type { LucideIcon } from "lucide-react-native";
import type { ReviewFile, ReviewPatch, ReviewPatchKind } from "@/lib/agents/review/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import {
  ChevronRight,
  File,
  FileCode,
  FileImage,
  FileJson,
  FileText,
  MessageSquareText,
} from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { directoryName, fileName } from "@/lib/agents/review/reviewFiles";
import { ReviewLineCounts } from "./ReviewLineCounts";

const NOTES: Readonly<Record<Exclude<ReviewPatchKind, "ready">, () => string>> = {
  loading: () => m.agents_review_file_loading(),
  binary: () => m.agents_review_file_binary(),
  empty: () => m.agents_review_file_no_content(),
  tooLarge: () => m.agents_review_file_too_large(),
  notStored: () => m.agents_review_file_not_stored(),
  failed: () => m.agents_review_file_failed(),
};

const ICONS_BY_EXTENSION: ReadonlyArray<readonly [RegExp, LucideIcon]> = [
  [/\.(?:[cm]?[jt]sx?|svelte|py|rb|go|rs|swift|kt|java|css|html?|sh|sql|ya?ml|toml)$/iu, FileCode],
  [/\.json[c5]?$/iu, FileJson],
  [/\.(?:mdx?|txt|rst)$/iu, FileText],
  [/\.(?:png|jpe?g|gif|webp|svg|ico)$/iu, FileImage],
];

export const reviewFileIcon = (path: string) =>
  ICONS_BY_EXTENSION.find(([pattern]) => pattern.test(path))?.[1] ?? File;

const patchNote = (patch: ReviewPatch | undefined) => {
  if (patch === undefined) return NOTES.loading();

  return patch.kind === "ready" ? undefined : NOTES[patch.kind]();
};

interface ReviewFileHeaderProps {
  readonly file: ReviewFile;
  readonly patch: ReviewPatch | undefined;
  readonly collapsed: boolean;
  readonly commentCount: number;
  readonly onToggle: () => void;
}

export const ReviewFileHeader = ({
  file,
  patch,
  collapsed,
  commentCount,
  onToggle,
}: ReviewFileHeaderProps) => {
  const note = patchNote(patch);
  const renamed = file.previousPath !== undefined && file.previousPath !== file.path;
  const directory = renamed ? file.previousPath : directoryName(file.path);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        collapsed
          ? m.agents_review_file_expand({ path: file.path })
          : m.agents_review_file_collapse({ path: file.path })
      }
      accessibilityState={note === undefined ? { expanded: !collapsed } : { disabled: true }}
      disabled={note !== undefined}
      onPress={onToggle}
      testID={`reviewFile:${file.path}`}
      className="min-h-12 flex-row items-center gap-2 border-border/70 border-y py-2 pr-3 pl-2 active:bg-foreground/[0.06]"
    >
      <View
        className={cn(note !== undefined && "opacity-40")}
        style={{ transform: [{ rotate: collapsed ? "0deg" : "90deg" }] }}
      >
        <Icon icon={ChevronRight} size={15} tone="secondary" />
      </View>
      <Icon icon={reviewFileIcon(file.path)} size={15} tone="secondary" />
      <View className="min-w-0 flex-1">
        <Text className="font-medium font-[Menlo] text-[13px] text-foreground leading-[18px]">
          {fileName(file.path)}
        </Text>
        {directory ? (
          <Text className="font-[Menlo] text-[11px] text-muted-foreground leading-[15px]">
            {renamed ? `${directory} →` : `${directory}/`}
          </Text>
        ) : null}
      </View>
      {commentCount > 0 ? (
        <View
          accessible
          accessibilityLabel={m.agents_review_tree_comment_count({ count: commentCount })}
          className="flex-row items-center gap-0.5"
        >
          <Icon icon={MessageSquareText} size={12} tone="secondary" />
          <Text className="text-caption1 text-muted-foreground">{commentCount}</Text>
        </View>
      ) : null}
      {note === undefined ? null : (
        <Text className="shrink-0 text-caption1 text-muted-foreground">{note}</Text>
      )}
      <ReviewLineCounts additions={file.additions} deletions={file.deletions} compact />
    </Pressable>
  );
};
