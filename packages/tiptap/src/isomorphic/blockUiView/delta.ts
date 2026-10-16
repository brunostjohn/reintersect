import type { MetricDelta, NumberDisplay } from "#isomorphic/blockUi/index.ts";
import type { ToneRole } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { formatBlockNumber } from "./number.ts";

export type DeltaDirection = "up" | "down" | "flat";

export type DeltaSentiment = "good" | "bad" | "neutral";

export type DeltaGlyph = "arrow-up-right" | "arrow-down-right" | "minus";

export interface DeltaView {
  readonly direction: DeltaDirection;
  readonly sentiment: DeltaSentiment;
  readonly tone: ToneRole;
  readonly glyph: DeltaGlyph;
  readonly text: string;
  readonly spoken: string;
}

export interface DeltaViewOptions {
  readonly delta: MetricDelta;
  readonly metric: NumberDisplay;
  readonly hydrated: boolean;
}

const SENTIMENT_TONES = {
  good: "success",
  bad: "danger",
  neutral: "neutral",
} as const satisfies { readonly [Sentiment in DeltaSentiment]: ToneRole };

const DIRECTION_GLYPHS = {
  up: "arrow-up-right",
  down: "arrow-down-right",
  flat: "minus",
} as const satisfies { readonly [Direction in DeltaDirection]: DeltaGlyph };

const directionOf = (value: number) =>
  Match.value(Math.sign(value)).pipe(
    Match.when(1, (): DeltaDirection => "up"),
    Match.when(-1, (): DeltaDirection => "down"),
    Match.orElse((): DeltaDirection => "flat"),
  );

const sentimentOf = (direction: DeltaDirection, goodWhen: MetricDelta["goodWhen"]) =>
  Match.value({ direction, goodWhen }).pipe(
    Match.when({ direction: "flat" }, (): DeltaSentiment => "neutral"),
    Match.when({ goodWhen: Match.undefined }, (): DeltaSentiment => "neutral"),
    Match.when(
      ({ direction: moved, goodWhen: wanted }) => moved === wanted,
      (): DeltaSentiment => "good",
    ),
    Match.orElse((): DeltaSentiment => "bad"),
  );

const spokenOf = (direction: DeltaDirection, sentiment: DeltaSentiment, amount: string) =>
  Match.value({ direction, sentiment }).pipe(
    Match.when({ direction: "flat" }, () => m.integration_blocks_data_delta_flat()),
    Match.when({ direction: "up", sentiment: "good" }, () =>
      m.integration_blocks_data_delta_up_better({ amount }),
    ),
    Match.when({ direction: "up", sentiment: "bad" }, () =>
      m.integration_blocks_data_delta_up_worse({ amount }),
    ),
    Match.when({ direction: "up" }, () => m.integration_blocks_data_delta_up({ amount })),
    Match.when({ sentiment: "good" }, () =>
      m.integration_blocks_data_delta_down_better({ amount }),
    ),
    Match.when({ sentiment: "bad" }, () => m.integration_blocks_data_delta_down_worse({ amount })),
    Match.orElse(() => m.integration_blocks_data_delta_down({ amount })),
  );

export const deltaView = ({ delta, metric, hydrated }: DeltaViewOptions): DeltaView => {
  const direction = directionOf(delta.value);
  const sentiment = sentimentOf(direction, delta.goodWhen);
  const display = delta.percent ? { format: "percent" as const } : metric;
  const shown = { ...display, density: "full" as const, hydrated };
  const { text } = formatBlockNumber({ ...shown, value: delta.value, signed: true });
  const { text: amount } = formatBlockNumber({ ...shown, value: Math.abs(delta.value) });

  return {
    direction,
    sentiment,
    tone: SENTIMENT_TONES[sentiment],
    glyph: DIRECTION_GLYPHS[direction],
    text,
    spoken: spokenOf(direction, sentiment, amount),
  };
};
