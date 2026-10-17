import type { NativeSyntheticEvent, TextLayoutEventData } from "react-native";
import type { FitPhase } from "@/lib/wordFit";
import { useState } from "react";
import { advanceFit, MEASURE } from "@/lib/wordFit";

interface FitState {
  key: string;
  phase: FitPhase;
}

export interface WordFitOptions {
  text: string;
  numberOfLines: number;
  width: number | undefined;
  cutting?: boolean;
  seed?: FitPhase;
}

export const useWordFit = ({
  text,
  numberOfLines,
  width,
  cutting = true,
  seed = MEASURE,
}: WordFitOptions) => {
  const key = `${width ?? ""}:${numberOfLines}:${cutting}:${text}`;
  const [state, setState] = useState<FitState>({ key, phase: seed });
  const phase = state.key === key ? state.phase : seed;

  if (state.key !== key) setState({ key, phase });

  const onProbeLayout = ({ nativeEvent }: NativeSyntheticEvent<TextLayoutEventData>) => {
    const lines = nativeEvent.lines.map((line) => line.text);
    setState((current) =>
      current.key === key
        ? { key, phase: advanceFit({ phase: current.phase, lines, text, numberOfLines, cutting }) }
        : current,
    );
  };

  const probeEnd = phase.kind === "verify" ? phase.cut : undefined;
  const probing = width !== undefined && (phase.kind === "measure" || phase.kind === "verify");

  return {
    phase,
    probe: probing ? { key: `${key}:${probeEnd ?? "all"}`, end: probeEnd } : undefined,
    onProbeLayout,
  };
};
