export interface RecordedState {
  readonly globalAlpha: number;
  readonly lineWidth: number;
  readonly font: string;
  readonly textAlign: string;
  readonly textBaseline: string;
  readonly fillStyle: string;
  readonly strokeStyle: string;
  readonly globalCompositeOperation: string;
  readonly transform: readonly number[];
}

export interface RecordedCall {
  readonly method: string;
  readonly args: readonly unknown[];
  readonly state: RecordedState;
}

const MEASURE_ADVANCE_PX = 6;

const IDENTITY = [1, 0, 0, 1, 0, 0];

interface MatrixSlot {
  value: readonly number[];
}

const INITIAL_STATE = {
  globalAlpha: 1,
  lineWidth: 1,
  font: "10px sans-serif",
  textAlign: "start",
  textBaseline: "alphabetic",
  fillStyle: "#000000",
  strokeStyle: "#000000",
  globalCompositeOperation: "source-over",
};

export const recordingContext = () => {
  const state = new Map<string, unknown>(Object.entries(INITIAL_STATE));
  const calls: RecordedCall[] = [];
  const touched = new Set<string>();
  const matrix: MatrixSlot = { value: IDENTITY };
  const snapshot = () =>
    ({ ...Object.fromEntries(state), transform: matrix.value }) as unknown as RecordedState;

  const effects = new Map<string, (args: readonly unknown[]) => unknown>([
    [
      "setTransform",
      (args) => {
        matrix.value = args.map(Number);
      },
    ],
    ["measureText", ([text]) => ({ width: String(text).length * MEASURE_ADVANCE_PX })],
  ]);

  const ctx = new Proxy(
    {},
    {
      get: (_target, key) => {
        const name = String(key);

        touched.add(name);

        if (state.has(name)) return state.get(name);

        return (...args: unknown[]) => {
          calls.push({ method: name, args, state: snapshot() });

          return effects.get(name)?.(args);
        };
      },
      set: (_target, key, value) => {
        touched.add(String(key));
        state.set(String(key), value);

        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;

  return {
    ctx,
    calls,
    touched,
    callsOf: (method: string) => calls.filter((call) => call.method === method),
  };
};
