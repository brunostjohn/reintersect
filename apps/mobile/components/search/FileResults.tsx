import type { SearchResultsProps } from "@/components/search/types";
import type { HitOf } from "@/lib/meilisearch/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Option, Schema } from "effect";
import { File, Film, Image } from "lucide-react-native";
import { Icon } from "@/components/native/Icon";
import { circleLabel, fromEpochSeconds, joinContext, shortDate } from "@/components/search/format";
import { SearchRow } from "@/components/search/SearchRow";
import { SearchSection } from "@/components/search/SearchSection";
import { highlightTokens, matchedSnippet } from "@/lib/meilisearch/highlight";

type Asset = HitOf<"assets">;
type AssetPart = HitOf<"assetParts">;

interface FileEntry {
  id: string;
  asset: Asset | undefined;
  part: AssetPart | undefined;
}

const fileEntries = ({ assets, assetParts }: SearchResultsProps["sections"]): FileEntry[] => {
  const assetIds = new Set(assets.map((asset) => asset.id));
  const firstPartByFile = new Map(
    [...assetParts].reverse().map((part) => [part.fileUploadId, part] as const),
  );
  const partOnly = assetParts.filter(
    (part) => !assetIds.has(part.fileUploadId) && firstPartByFile.get(part.fileUploadId) === part,
  );
  return [
    ...assets.map((asset) => ({ id: asset.id, asset, part: firstPartByFile.get(asset.id) })),
    ...partOnly.map((part) => ({ id: part.fileUploadId, asset: undefined, part })),
  ];
};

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

type CirclesById = ReadonlyMap<string, { emoji: string | null; name: string }>;

const useCirclesById = (): CirclesById => {
  const [memberships] = useQuery(queries.circles.myCircles());
  return new Map(memberships.flatMap(({ team }) => (team ? [[team.id, team] as const] : [])));
};

interface FileBylineOptions {
  entry: FileEntry;
  circles: CirclesById;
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

interface FileResultRowProps extends Pick<SearchResultsProps, "open" | "recordSearch"> {
  entry: FileEntry;
  circles: CirclesById;
}

const FileResultRow = ({ entry, circles, open, recordSearch }: FileResultRowProps) => {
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
        fileByline({ entry, circles, author: authorFirstName(source?.authorMemberId) }),
      ])}
      leading={<Icon icon={fileIcon(entry)} />}
      onPress={() => {
        recordSearch({ type: "file", fileUploadId: id, ...(postId ? { postId } : {}) });
        if (isVideo(entry)) {
          open.openVideo(id, part?.startMs);
          return;
        }
        open.openFile(id, part && PAGED_PART_KINDS.has(part.kind) ? part.number : undefined);
      }}
    />
  );
};

export const FileResults = ({ sections, open, recordSearch }: SearchResultsProps) => {
  const files = fileEntries(sections);
  const circles = useCirclesById();
  if (files.length === 0) return null;

  return (
    <SearchSection title={m.palette_category_files()}>
      {files.map((entry) => (
        <FileResultRow
          key={entry.id}
          entry={entry}
          circles={circles}
          open={open}
          recordSearch={recordSearch}
        />
      ))}
    </SearchSection>
  );
};
