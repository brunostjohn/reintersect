import type { Size } from "react-native-zoom-toolkit";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { TriangleAlert } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Gallery } from "react-native-zoom-toolkit";
import { Icon } from "@/components/native/Icon";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { API_URL } from "@/lib/constants";
import { PageIndicator } from "./PageIndicator";
import { ZoomableImage } from "./ZoomableImage";

const RENDER_WIDTH = 1536;
const PAGE_GAP = 16;
const INDICATOR_OFFSET = 12;

const renderUri = (id: string, page: number | null) => {
  const base = `${API_URL}/asset/image/${encodeURIComponent(id)}?w=${RENDER_WIDTH}&f=jpeg`;
  return page === null ? base : `${base}&p=${page - 1}`;
};

interface PageFailureProps {
  page: number;
  container: Size<number>;
  onRetry: () => void;
}

const PageFailure = ({ page, container, onRetry }: PageFailureProps) => (
  <View className="items-center justify-center gap-2 px-10" style={container}>
    <Icon icon={TriangleAlert} size={28} tone="tertiary" strokeWidth={1.75} />
    <Text className="text-center text-muted-foreground text-subhead">
      {m.mobile_file_page_unavailable({ page })}
    </Text>
    <Pressable
      onPress={onRetry}
      accessibilityRole="button"
      hitSlop={8}
      className="min-h-11 justify-center px-3 active:opacity-50"
    >
      <Text className="font-medium text-body text-foreground">{m.common_actions_retry()}</Text>
    </Pressable>
  </View>
);

interface PageDiscovery {
  count: number;
  final: boolean;
}

export interface FilePagesViewerProps {
  id: string;
  paged: boolean;
  initialPage: number;
  pageCount: number | undefined;
  chromeHidden: boolean;
  onToggleChrome: () => void;
  onPreviewFailed: () => void;
}

export const FilePagesViewer = ({
  id,
  paged,
  initialPage,
  pageCount,
  chromeHidden,
  onToggleChrome,
  onPreviewFailed,
}: FilePagesViewerProps) => {
  const headers = useAuthHeaders();
  const insets = useSafeAreaInsets();
  const [container, setContainer] = useState<Size<number> | null>(null);
  const [activePage, setActivePage] = useState(initialPage);
  const [discovery, setDiscovery] = useState<PageDiscovery>({
    count: paged ? initialPage + 1 : 1,
    final: !paged,
  });
  const [failedPages, setFailedPages] = useState<ReadonlySet<number>>(new Set());
  const [attempts, setAttempts] = useState<Readonly<Record<number, number>>>({});
  const final = discovery.final || pageCount !== undefined;
  const pages = Array.range(1, Math.max(pageCount ?? discovery.count, 1));

  const pageLoaded = (page: number) => {
    if (final || page !== discovery.count) return;
    setDiscovery({ count: page + 1, final: false });
  };

  const pageFailed = (page: number) => {
    if (page === 1) {
      onPreviewFailed();
      return;
    }
    if (!final && page > initialPage) {
      setDiscovery({ count: page - 1, final: true });
      return;
    }
    setFailedPages((current) => new Set([...current, page]));
  };

  const retryPage = (page: number) => {
    setFailedPages((current) => new Set([...current].filter((failed) => failed !== page)));
    setAttempts((current) => ({ ...current, [page]: (current[page] ?? 0) + 1 }));
  };

  return (
    <View
      className="flex-1"
      onLayout={({ nativeEvent: { layout } }) =>
        setContainer({ width: layout.width, height: layout.height })
      }
    >
      {container === null ? null : (
        <Gallery
          data={pages}
          keyExtractor={(page) => `${page}:${attempts[page] ?? 0}`}
          initialIndex={Math.min(initialPage, pages.length) - 1}
          vertical={paged}
          gap={PAGE_GAP}
          tapOnEdgeToItem={false}
          onTap={onToggleChrome}
          onIndexChange={(index) => setActivePage(index + 1)}
          renderItem={(page) =>
            failedPages.has(page) ? (
              <PageFailure page={page} container={container} onRetry={() => retryPage(page)} />
            ) : (
              <ZoomableImage
                uri={renderUri(id, paged ? page : null)}
                headers={headers}
                container={container}
                cachePolicy="none"
                alt={paged ? m.mobile_file_page({ page }) : undefined}
                onLoad={() => pageLoaded(page)}
                onError={() => pageFailed(page)}
              />
            )
          }
        />
      )}
      {paged && !chromeHidden ? (
        <View
          pointerEvents="none"
          className="absolute inset-x-0 items-center"
          style={{ bottom: insets.bottom + INDICATOR_OFFSET }}
        >
          <PageIndicator page={activePage} total={final ? pages.length : undefined} />
        </View>
      ) : null}
    </View>
  );
};
