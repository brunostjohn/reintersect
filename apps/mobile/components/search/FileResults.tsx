import type {
  FileEntry,
  SearchCircleSummary,
  SearchHitItem,
  SearchRowContext,
} from "@/components/search/types";
import { m } from "@reintersect/copy/messages";
import { Option, Schema } from "effect";
import { File, Film, Image } from "lucide-react-native";
import { Icon } from "@/components/native/Icon";
import { circleLabel, fromEpochSeconds, joinContext, shortDate } from "@/components/search/format";
import { SearchRow } from "@/components/search/SearchRow";
import { highlightTokens, matchedSnippet } from "@/lib/meilisearch/highlight";

const isVideo = ({ asset, part }: FileEntry) => asset?.kind === "video" || part?.kind === "segment";

const fileIcon = (entry: FileEntry) => {
  if (isVideo(entry)) return Film;
  if (entry.asset?.kind === "image") return Image;
  return File;
};

const PAGED_PART_KINDS: ReadonlySet<string> = new Set(["page", "slide"]);

const RelationRef = Schema.Struct({ id: Schema.String });
const AuthorRef = Schema.Struct({ firstName: Schema.String });

const relationId = (value: unknown) =>
  Schema.decodeUnknownOption(Schema.String)(value).pipe(
    Option.orElse(() =>
      Schema.decodeUnknownOption(RelationRef)(value).pipe(Option.map(({ id }) => id)),
    ),
    Option.getOrUndefined,
  );

const authorFirstName = (value: unknown) =>
  Schema.decodeUnknownOption(AuthorRef)(value).pipe(
    Option.map(({ firstName }) => firstName),
    Option.getOrUndefined,
  );

interface FileBylineOptions {
  entry: FileEntry;
  circles: ReadonlyMap<string, SearchCircleSummary>;
  author: string | undefined;
}

const fileByline = ({ entry: { asset, part }, circles, author }: FileBylineOptions) => {
  const source = asset ?? part;
  if (source === undefined) return undefined;
  const date = Number.isFinite(source.createdAt)
    ? shortDate(fromEpochSeconds(source.createdAt))
    : undefined;
  if (source.source === "agent_conversation") {
    return joinContext([m.palette_agent_chat_context(), date]);
  }
  const circle = circleLabel(source.teamId ? circles.get(source.teamId) : undefined);
  return joinContext([
    author && circle ? m.mobile_search_result_context({ author, circle }) : circle,
    date,
  ]);
};

interface FileResultRowProps {
  item: Extract<SearchHitItem, { kind: "file" }>;
  context: SearchRowContext;
}

export const FileResultRow = ({ item: { entry }, context }: FileResultRowProps) => {
  const { asset, part, id } = entry;
  const source = asset ?? part;
  const fileName = asset?.fileName ?? part?.fileName ?? m.common_labels_file();
  const caption = asset?.caption ? highlightTokens({ text: asset.caption }) : undefined;
  const postId = relationId(source?.postId);

  return (
    <SearchRow
      title={highlightTokens({ text: fileName, matches: source?._matchesPosition?.fileName })}
      snippet={(asset ? matchedSnippet(asset, ["caption"]) : undefined) ?? caption}
      subtitle={joinContext([
        part?.label,
        fileByline({
          entry,
          circles: context.circlesById,
          author: authorFirstName(source?.authorMemberId),
        }),
      ])}
      leading={<Icon icon={fileIcon(entry)} />}
      onPress={() => {
        context.recordSearch({ type: "file", fileUploadId: id, ...(postId ? { postId } : {}) });
        if (isVideo(entry)) {
          context.open.openVideo(id, part?.startMs);
          return;
        }
        context.open.openFile(
          id,
          part && PAGED_PART_KINDS.has(part.kind) ? part.number : undefined,
        );
      }}
    />
  );
};
