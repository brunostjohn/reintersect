import type { FileHandle } from "node:fs/promises";
import type { CDPSession, Page, TestInfo } from "@playwright/test";
import { open } from "node:fs/promises";
import { Array, Order } from "effect";

const CPU_THROTTLE_RATE = Number(process.env.PERF_CPU_THROTTLE ?? 4);
const TRACE_ENABLED = process.env.PERF_TRACE === "1";
const TEXT_OPCODE = 1;
const BINARY_OPCODE = 2;

const TRACE_CATEGORIES = [
  "devtools.timeline",
  "disabled-by-default-devtools.timeline.frame",
  "blink.user_timing",
  "gpu",
  "disabled-by-default-devtools.timeline",
];

interface SocketTally {
  url: string;
  bytes: number;
  frames: number;
}

interface TraceOptions {
  testInfo: TestInfo;
  scenario: string;
}

interface TraceCompletion {
  stream?: string;
  dataLossOccurred: boolean;
}

interface DrainTraceOptions {
  session: CDPSession;
  stream: string;
  file: FileHandle;
}

const BY_BYTES_DESC = Order.mapInput(
  Order.reverse(Order.number),
  (tally: SocketTally) => tally.bytes,
);

const summarizeSockets = (tallies: readonly SocketTally[]) => {
  const sockets = Array.sort(tallies, BY_BYTES_DESC);

  return {
    totalBytes: sockets.reduce((total, { bytes }) => total + bytes, 0),
    totalFrames: sockets.reduce((total, { frames }) => total + frames, 0),
    largest: sockets.at(0) ?? null,
    sockets,
  };
};

const drainTraceStream = async ({ session, stream, file }: DrainTraceOptions) => {
  const chunk = await session.send("IO.read", { handle: stream });
  await file.write(Buffer.from(chunk.data, chunk.base64Encoded === true ? "base64" : "utf8"));

  if (!chunk.eof) await drainTraceStream({ session, stream, file });
};

export const startCdp = async (page: Page) => {
  const session = await page.context().newCDPSession(page);
  const socketUrls = new Map<string, string>();
  const tallies = new Map<string, SocketTally>();

  session.on("Network.webSocketCreated", ({ requestId, url }) => {
    socketUrls.set(requestId, url.split("?")[0]);
  });
  session.on("Network.webSocketFrameReceived", ({ requestId, response }) => {
    if (response.opcode !== TEXT_OPCODE && response.opcode !== BINARY_OPCODE) return;

    const url = socketUrls.get(requestId) ?? `unknown socket ${requestId}`;
    const tally = tallies.get(url) ?? { url, bytes: 0, frames: 0 };
    const encoding = response.opcode === BINARY_OPCODE ? "base64" : "utf8";
    tallies.set(url, {
      url,
      bytes: tally.bytes + Buffer.byteLength(response.payloadData, encoding),
      frames: tally.frames + 1,
    });
  });

  await session.send("Performance.enable");
  await session.send("Network.enable");
  await session.send("Emulation.setCPUThrottlingRate", { rate: CPU_THROTTLE_RATE });

  return {
    readMetrics: async () => {
      const { metrics } = await session.send("Performance.getMetrics");
      return Object.fromEntries(metrics.map(({ name, value }) => [name, value] as const));
    },
    resetSockets: () => tallies.clear(),
    readSockets: () => summarizeSockets([...tallies.values()]),
    startTrace: async ({ testInfo, scenario }: TraceOptions) => {
      if (!TRACE_ENABLED) return () => Promise.resolve();

      await session.send("Tracing.start", {
        transferMode: "ReturnAsStream",
        traceConfig: {
          recordMode: "recordAsMuchAsPossible",
          includedCategories: TRACE_CATEGORIES,
        },
      });

      return async () => {
        const completed = new Promise<TraceCompletion>((resolve) => {
          session.once("Tracing.tracingComplete", resolve);
        });
        await session.send("Tracing.end");

        const { stream, dataLossOccurred } = await completed;
        if (stream === undefined) throw new Error(`the ${scenario} trace ended without a stream`);

        const name = `${scenario}.trace.json`;
        const path = testInfo.outputPath(name);
        const file = await open(path, "w");
        await drainTraceStream({ session, stream, file });
        await file.close();
        await session.send("IO.close", { handle: stream });

        if (dataLossOccurred) {
          testInfo.annotations.push({ type: "trace data loss", description: name });
        }
        await testInfo.attach(name, { path, contentType: "application/json" });
      };
    },
  };
};
