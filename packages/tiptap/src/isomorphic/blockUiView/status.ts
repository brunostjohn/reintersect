import type { StatusState } from "#isomorphic/blockUi/index.ts";
import type { StatusPresentation, StatusText } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { normalizedLabel } from "#isomorphic/blockUi/index.ts";

export interface StatusTextOptions {
  readonly state: StatusState;
  readonly label?: string | undefined;
}

export const STATUS_PRESENTATIONS = {
  neutral: {
    tone: "neutral",
    glyph: "circle-dot",
    text: m.integration_blocks_data_state_neutral,
  },
  queued: {
    tone: "neutral",
    glyph: "circle-dashed",
    text: m.integration_blocks_data_state_queued,
  },
  running: {
    tone: "info",
    glyph: "loader-circle",
    text: m.integration_blocks_data_state_running,
  },
  success: {
    tone: "success",
    glyph: "circle-check",
    text: m.integration_blocks_data_state_success,
  },
  warning: {
    tone: "warning",
    glyph: "triangle-alert",
    text: m.integration_blocks_data_state_warning,
  },
  failure: { tone: "danger", glyph: "circle-x", text: m.common_status_failed },
  done: {
    tone: "success",
    glyph: "circle-check-big",
    text: m.integration_blocks_data_state_done,
  },
  cancelled: {
    tone: "neutral",
    glyph: "circle-slash",
    text: m.integration_blocks_data_state_cancelled,
  },
  skipped: { tone: "neutral", glyph: "circle-minus", text: m.common_status_skipped },
  blocked: { tone: "warning", glyph: "ban", text: m.integration_blocks_data_state_blocked },
} as const satisfies { readonly [State in StatusState]: StatusPresentation };

export const statusText = ({ state, label }: StatusTextOptions): StatusText => {
  const text = STATUS_PRESENTATIONS[state].text();

  if (label === undefined || normalizedLabel(label) === normalizedLabel(text)) {
    return { visible: label ?? text, spoken: text };
  }

  return {
    visible: label,
    spoken: m.integration_blocks_data_status_spoken({ label, state: text }),
  };
};
