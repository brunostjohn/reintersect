import type { ScrollWriteLedger } from "./scrollWriteLedger";
import type { SensorEvent } from "./types";
import { CorrectionBudget } from "./correctionBudget";
import { type GateFlushContext, GestureGate } from "./gestureGate";
import { InputSensors } from "./inputSensors.svelte";
import { createWritePaths, ScrollOwnership } from "./scrollOwnership";

export interface ScrollControlOptions {
  ledger: ScrollWriteLedger;
  applyCorrection: (delta: number) => void;
  flushGesture: (context: GateFlushContext) => void;
  isWithinEndSlack?: () => boolean;
  schedule?: (run: () => void) => void;
}

export const createScrollControl = ({
  ledger,
  applyCorrection,
  flushGesture,
  isWithinEndSlack,
  schedule,
}: ScrollControlOptions) => {
  const sensors = new InputSensors();
  const ownership = new ScrollOwnership({ isWithinEndSlack });
  const gate = new GestureGate(flushGesture);
  const budget = new CorrectionBudget({
    write: applyCorrection,
    divert: (delta) => gate.capture("correction", delta),
    schedule,
  });
  const { intentWrite, invariantWrite } = createWritePaths({ ownership, gate, budget });

  const onSensorEvent = (event: SensorEvent) => {
    if (event.type === "settle") {
      if (gate.held) {
        const straggler = budget.drain();
        if (straggler !== 0) gate.capture("correction", straggler);
      }

      gate.release();
      ownership.settle({ withinEndSlack: isWithinEndSlack?.() ?? false });
      return;
    }

    if (event.kind === "touch" || event.kind === "trackDrag") gate.hold();
    ownership.userEvent({ input: event.kind, momentum: event.momentum });
  };

  const attach = (element: Element) => {
    const detachSensors = sensors.attach(element);
    const unsubscribeSensors = sensors.subscribe(onSensorEvent);
    const uninstallCapture = ledger.installCapture((delta) => {
      if (!gate.held) return false;

      if (delta !== 0) gate.capture("coreAdjustment", delta);
      return true;
    });
    const unsubscribeLedger = ledger.subscribe((kind) => {
      if (kind !== "user") return;

      ownership.userEvent({ input: sensors.kind ?? "wheel", momentum: sensors.momentum });
    });

    return () => {
      unsubscribeLedger();
      uninstallCapture();
      unsubscribeSensors();
      detachSensors();
      gate.discard();
      ownership.reset();
    };
  };

  return { sensors, ownership, gate, budget, intentWrite, invariantWrite, attach };
};
