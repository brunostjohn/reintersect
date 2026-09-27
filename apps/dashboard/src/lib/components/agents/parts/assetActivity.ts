import type { PartByType } from "$lib/components/agents/parts/types";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema";
import { ALERT_ICON, BAN_ICON, type PartActivity } from "./activity";
import { ongoingLabel, settledLabel } from "./sentence";

type ViewAssetOutput = Extract<
  PartByType<"tool-ViewAsset">,
  { state: "output-available" }
>["output"];

type ViewAssetRange = NonNullable<ViewAssetOutput["range"]>;

type ViewAssetVideo = NonNullable<ViewAssetOutput["video"]>;

const rangeLabel = (range: ViewAssetRange, fileName: string) => {
  const single = range.from === range.to;

  switch (range.kind) {
    case "page":
      return single
        ? m.agents_activity_view_asset_page_named({ page: range.from, fileName })
        : m.agents_activity_view_asset_pages_named({ from: range.from, to: range.to, fileName });
    case "slide":
      return single
        ? m.agents_activity_view_asset_slide_named({ slide: range.from, fileName })
        : m.agents_activity_view_asset_slides_named({ from: range.from, to: range.to, fileName });
    case "sheet":
      if (range.rows) {
        return m.agents_activity_view_asset_rows_named({
          from: range.rows.from,
          to: range.rows.to,
          fileName,
        });
      }

      return m.agents_activity_view_asset_sheet_named({
        sheet: range.label ?? String(range.from),
        fileName,
      });
    case "section":
      return m.agents_activity_view_asset_section_named({
        section: range.label ?? String(range.from),
        fileName,
      });
    case "segment":
      if (single && range.label) {
        return m.agents_activity_view_asset_moment_named({ moment: range.label, fileName });
      }

      return m.agents_activity_asset_group_viewed_moments({
        count: range.to - range.from + 1,
        fileName,
      });
  }
};

const videoSpanLabel = ({ fromMs, toMs, durationMs }: ViewAssetVideo, fileName: string) => {
  const endMs = toMs ?? durationMs;

  if (endMs === undefined || endMs <= fromMs) return;
  if (fromMs === 0 && (durationMs === undefined || endMs >= durationMs)) return;

  return m.agents_activity_view_asset_moments_named({
    from: formatVideoTimestamp(fromMs),
    to: formatVideoTimestamp(endMs),
    fileName,
  });
};

const viewedLabel = (output: ViewAssetOutput) => {
  const fileName = output.fileName.trim();

  if (output.video !== undefined) {
    if (!fileName) return m.video_activity_read_transcript();

    return (
      videoSpanLabel(output.video, fileName) ?? m.video_activity_read_transcript_of({ fileName })
    );
  }
  if (!fileName) return m.agents_activity_view_asset_viewed();
  if (output.delivery === "outline")
    return m.agents_activity_view_asset_outline_named({ fileName });
  if (output.range) return rangeLabel(output.range, fileName);

  return m.agents_activity_view_asset_viewed_named({ fileName });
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

  const fileName = part.output.fileName.trim();
  const count = part.output.results.length;

  return {
    icon,
    label: settledLabel(
      count > 0
        ? m.agents_activity_find_in_asset_found_named({ count, fileName })
        : m.agents_activity_find_in_asset_found_nothing_named({ fileName }),
    ),
  };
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

  const fileName = part.output.fileName.trim();

  return {
    icon,
    label: settledLabel(
      fileName
        ? m.agents_activity_render_asset_page_rendered_named({ page: part.output.page, fileName })
        : m.agents_activity_render_asset_page_rendered(),
    ),
  };
};
