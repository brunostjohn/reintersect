import { useFrozenRanking } from "./useFrozenRanking";

interface PinnedSignal {
  readonly pinPosition: string | null;
}

export const usePinnedSignals = <S extends PinnedSignal>(
  signals: ReadonlyArray<S>,
  idOf: (signal: S) => string,
) =>
  useFrozenRanking(
    () => signals,
    signals.map((signal) => `${idOf(signal)}:${signal.pinPosition ?? ""}`).join("|"),
  );
