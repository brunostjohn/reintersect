import type { PartByType } from "$lib/components/agents/parts/types";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema";
import { ALERT_ICON, BAN_ICON, type PartActivity } from "./activity";
import { ongoingLabel, settledLabel } from "./sentence";

type ViewAssetOutput = Extract<
  PartByType<"tool-ViewAsset">,
  { state: "output-available" }
>["output"];

type ViewAssetRange = NonNullable<NonNullable<ViewAssetOutput>["range"]>;

type ViewAssetVideo = NonNullable<NonNullable<ViewAssetOutput>["video"]>;

const rangeLabel = ({ from, to, kind, label, rows }: ViewAssetRange, fileName: string) => {
  if (from === undefined || to === undefined) return;

  const single = from === to;

  switch (kind) {
    case "page":
      return single
        ? m.agents_activity_view_asset_page_named({ page: from, fileName })
        : m.agents_activity_view_asset_pages_named({ from, to, fileName });
    case "slide":
      return single
        ? m.agents_activity_view_asset_slide_named({ slide: from, fileName })
        : m.agents_activity_view_asset_slides_named({ from, to, fileName });
    case "sheet":
      if (rows?.from !== undefined && rows.to !== undefined) {
        return m.agents_activity_view_asset_rows_named({ from: rows.from, to: rows.to, fileName });
      }

      return m.agents_activity_view_asset_sheet_named({ sheet: label ?? String(from), fileName });
    case "section":
      return m.agents_activity_view_asset_section_named({
        section: label ?? String(from),
        fileName,
      });
    case "segment":
      if (single && label) {
        return m.agents_activity_view_asset_moment_named({ moment: label, fileName });
      }

      return m.agents_activity_asset_group_viewed_moments({ count: to - from + 1, fileName });
    default:
      return;
  }
};

const videoSpanLabel = ({ fromMs, toMs, durationMs }: ViewAssetVideo, fileName: string) => {
  const endMs = toMs ?? durationMs;

  if (fromMs === undefined || endMs === undefined || endMs <= fromMs) return;
  if (fromMs === 0 && (durationMs === undefined || endMs >= durationMs)) return;

  return m.agents_activity_view_asset_moments_named({
    from: formatVideoTimestamp(fromMs),
    to: formatVideoTimestamp(endMs),
    fileName,
  });
};

const viewedLabel = (output: ViewAssetOutput) => {
  const fileName = output?.fileName?.trim();
  const video = output?.video;
  const range = output?.range;

  if (video !== undefined) {
    if (!fileName) return m.video_activity_read_transcript();

    return videoSpanLabel(video, fileName) ?? m.video_activity_read_transcript_of({ fileName });
  }
  if (!fileName) return m.agents_activity_view_asset_viewed();
  if (output?.delivery === "outline") {
    return m.agents_activity_view_asset_outline_named({ fileName });
  }

  const ranged = range === undefined ? undefined : rangeLabel(range, fileName);

  return ranged ?? m.agents_activity_view_asset_viewed_named({ fileName });
};

export const getViewAssetActivity = (part: PartByType<"tool-ViewAsset">): PartActivity => {
  const icon = { type: "file" } as const;

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: m.agents_activity_view_asset_failed() };
  }
  if (part.state === "output-denied") {
    return { icon: BAN_ICON, label: m.agents_activity_view_asset_declined() };
  }
  if (part.state !== "output-available") {
    return { icon, label: ongoingLabel(m.agents_activity_view_asset_viewing()) };
  }

  return { icon, label: settledLabel(viewedLabel(part.output)) };
};

export const getFindInAssetActivity = (part: PartByType<"tool-FindInAsset">): PartActivity => {
  const icon = { type: "search" } as const;

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: m.agents_activity_find_in_asset_failed() };
  }
  if (part.state === "output-denied") {
    return { icon: BAN_ICON, label: m.agents_activity_find_in_asset_declined() };
  }
  if (part.state !== "output-available") {
    const query = part.state === "input-streaming" ? undefined : part.input?.query?.trim();
    if (!query) return { icon, label: ongoingLabel(m.agents_activity_find_in_asset_searching()) };

    return { icon, label: ongoingLabel(m.agents_activity_find_in_asset_searching_for({ query })) };
  }

  const fileName = part.output?.fileName?.trim();
  const count = part.output?.results?.length;

  if (!fileName || count === undefined) {
    return { icon, label: settledLabel(m.agents_activity_find_in_asset_searched()) };
  }

  return {
    icon,
    label: settledLabel(
      count > 0
        ? m.agents_activity_find_in_asset_found_named({ count, fileName })
        : m.agents_activity_find_in_asset_found_nothing_named({ fileName }),
    ),
  };
};

type WaitForVideoOutput = Extract<
  PartByType<"tool-WaitForVideo">,
  { state: "output-available" }
>["output"];

const waitedLabel = (output: WaitForVideoOutput) => {
  const status = output !== undefined && "status" in output ? output.status : undefined;
  const fileName = output !== undefined && "fileName" in output ? output.fileName?.trim() : "";

  if (status === "still_processing") return m.agents_activity_wait_for_video_still_processing();
  if (status === "failed") return m.agents_activity_wait_for_video_unprocessed();
  if (!fileName) return m.agents_activity_wait_for_video_watched();

  return m.agents_activity_wait_for_video_watched_named({ fileName });
};

export const getWaitForVideoActivity = (part: PartByType<"tool-WaitForVideo">): PartActivity => {
  const icon = { type: "eye" } as const;

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: m.agents_activity_wait_for_video_failed() };
  }
  if (part.state === "output-denied") {
    return { icon: BAN_ICON, label: m.agents_activity_wait_for_video_declined() };
  }
  if (part.state !== "output-available") {
    return { icon, label: ongoingLabel(m.agents_activity_wait_for_video_waiting()) };
  }

  return { icon, label: settledLabel(waitedLabel(part.output)) };
};

export const getRenderAssetPageActivity = (
  part: PartByType<"tool-RenderAssetPage">,
): PartActivity => {
  const icon = { type: "camera" } as const;

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: m.agents_activity_render_asset_page_failed() };
  }
  if (part.state === "output-denied") {
    return { icon: BAN_ICON, label: m.agents_activity_render_asset_page_declined() };
  }
  if (part.state !== "output-available") {
    return { icon, label: ongoingLabel(m.agents_activity_render_asset_page_rendering()) };
  }

  const fileName = part.output?.fileName?.trim();
  const page = part.output?.page;

  return {
    icon,
    label: settledLabel(
      fileName && page !== undefined
        ? m.agents_activity_render_asset_page_rendered_named({ page, fileName })
        : m.agents_activity_render_asset_page_rendered(),
    ),
  };
};
