import type { PartActivity } from "./activity";
import type { PartByType } from "./types";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { hostnameOf } from "$lib/favicon";
import { ALERT_ICON, BAN_ICON } from "./activity";
import { ongoingLabel, settledLabel } from "./sentence";

type ViewLinkOutput = Extract<PartByType<"tool-ViewLink">, { state: "output-available" }>["output"];

const pageNameOf = (url: string | undefined, title?: string) => {
  const trimmedTitle = title?.trim();

  if (trimmedTitle) return trimmedTitle;

  const trimmedUrl = url?.trim();

  if (!trimmedUrl) return;

  return Option.getOrElse(hostnameOf(trimmedUrl), () => trimmedUrl);
};

const readLabel = (output: ViewLinkOutput) => {
  const title = pageNameOf(output?.url, output?.title);
  const range = output?.range;

  if (output?.delivery === "unsupported") {
    return title
      ? m.agents_activity_view_link_unsupported_named({ title })
      : m.agents_activity_view_link_failed();
  }
  if (!title) return m.agents_activity_view_link_read();
  if (output?.delivery === "outline") return m.agents_activity_view_link_outline_named({ title });
  if (range?.from === undefined || range.to === undefined) {
    return m.agents_activity_view_link_read_named({ title });
  }
  if (range.from === range.to) {
    return m.agents_activity_view_link_part_named({ part: range.from, title });
  }

  return m.agents_activity_view_link_parts_named({ from: range.from, to: range.to, title });
};

export const getViewLinkActivity = (part: PartByType<"tool-ViewLink">): PartActivity => {
  const icon = { type: "globe" } as const;

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: m.agents_activity_view_link_failed() };
  }
  if (part.state === "output-denied") {
    return { icon: BAN_ICON, label: m.agents_activity_view_link_declined() };
  }
  if (part.state !== "output-available") {
    const title = pageNameOf(part.state === "input-streaming" ? undefined : part.input?.url);

    return {
      icon,
      label: ongoingLabel(
        title
          ? m.agents_activity_view_link_reading_named({ title })
          : m.agents_activity_view_link_reading(),
      ),
    };
  }

  return { icon, label: settledLabel(readLabel(part.output)) };
};

export const getFindInLinkActivity = (part: PartByType<"tool-FindInLink">): PartActivity => {
  const icon = { type: "search" } as const;

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: m.agents_activity_find_in_link_failed() };
  }
  if (part.state === "output-denied") {
    return { icon: BAN_ICON, label: m.agents_activity_find_in_link_declined() };
  }

  const input = part.state === "input-streaming" ? undefined : part.input;
  const query = input?.query?.trim();

  if (part.state !== "output-available") {
    const title = pageNameOf(input?.url);

    if (title && query) {
      return {
        icon,
        label: ongoingLabel(m.agents_activity_find_in_link_searching_named({ title, query })),
      };
    }

    return { icon, label: ongoingLabel(m.agents_activity_find_in_link_searching()) };
  }

  const title = pageNameOf(part.output?.url, part.output?.title);

  return {
    icon,
    label: settledLabel(
      title && query
        ? m.agents_activity_find_in_link_searched_named({ title, query })
        : m.agents_activity_find_in_link_searched(),
    ),
  };
};
