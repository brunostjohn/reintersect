export interface TerminalWriterSink {
  readonly write: (data: string, done: () => void) => void;
  readonly reset: () => void;
  readonly settle: () => void;
}

export interface TerminalOutputChunk {
  readonly cursor: number;
  readonly content: string;
}

interface OutputEntry {
  readonly kind: "output";
}

interface ChunkEntry {
  readonly kind: "chunk";
  readonly content: string;
}

type WriteEntry = OutputEntry | ChunkEntry;

export const createTerminalWriter = (sink: TerminalWriterSink) => {
  const queue: WriteEntry[] = [];
  const seenCursors = new Set<number>();
  let desiredOutput = "";
  let renderedOutput = "";
  let writing = false;

  const startWrite = (data: string, commit?: () => void) => {
    writing = true;
    sink.write(data, () => {
      writing = false;
      commit?.();
      sink.settle();
      drain();
    });
  };

  const startOutputWrite = () => {
    const nextOutput = desiredOutput;
    if (nextOutput === renderedOutput) return false;

    const appended = nextOutput.startsWith(renderedOutput);
    if (!appended) sink.reset();

    startWrite(appended ? nextOutput.slice(renderedOutput.length) : nextOutput, () => {
      renderedOutput = nextOutput;
    });

    return true;
  };

  const drain = () => {
    if (writing) return;

    while (queue.length > 0) {
      const entry = queue.shift();
      if (!entry) return;

      if (entry.kind === "chunk") {
        startWrite(entry.content);

        return;
      }

      if (startOutputWrite()) return;
    }
  };

  const setOutput = (output: string) => {
    desiredOutput = output;
    queue.push({ kind: "output" });
    drain();
  };

  const appendChunks = (chunks: ReadonlyArray<TerminalOutputChunk>) => {
    const fresh = chunks.filter(({ cursor }) => !seenCursors.has(cursor));
    if (fresh.length === 0) return;

    for (const { cursor } of fresh) seenCursors.add(cursor);

    queue.push({ kind: "chunk", content: fresh.map(({ content }) => content).join("") });
    drain();
  };

  const clear = () => {
    queue.length = 0;
    seenCursors.clear();
    desiredOutput = "";
    renderedOutput = "";
    writing = false;
  };

  return { setOutput, appendChunks, clear };
};
