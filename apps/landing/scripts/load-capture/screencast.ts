import type { CDPSession } from "@playwright/test";
import type { FrameRecord } from "./types.ts";
import { rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

const indexLabel = (value: number) => String(value).padStart(4, "0");

const timeLabel = (ms: number) => `${ms < 0 ? "-" : ""}${String(Math.abs(ms)).padStart(6, "0")}`;

export interface ScreencastOptions {
  client: CDPSession;
  framesDir: string;
  width: number;
  height: number;
}

export const createScreencast = ({ client, framesDir, width, height }: ScreencastOptions) => {
  const state = {
    collecting: false,
    frames: [] as Omit<FrameRecord, "file" | "msSinceNavStart">[],
    pending: [] as Promise<void>[],
    ackErrors: [] as string[],
  };

  client.on("Page.screencastFrame", (frame) => {
    const ack = client
      .send("Page.screencastFrameAck", { sessionId: frame.sessionId })
      .then(() => undefined)
      .catch((error) => {
        state.ackErrors.push(String(error));
      });
    state.pending.push(ack);
    if (!state.collecting) return;

    const index = state.frames.length;
    state.frames.push({
      index,
      epochMs: (frame.metadata.timestamp ?? 0) * 1000,
      scrollOffsetY: frame.metadata.scrollOffsetY ?? 0,
      deviceWidth: frame.metadata.deviceWidth ?? width,
      deviceHeight: frame.metadata.deviceHeight ?? height,
    });
    state.pending.push(
      writeFile(
        join(framesDir, `frame-${indexLabel(index)}.png`),
        Buffer.from(frame.data, "base64"),
      ),
    );
  });

  const start = () =>
    client.send("Page.startScreencast", {
      format: "png",
      maxWidth: width,
      maxHeight: height,
      everyNthFrame: 1,
    });

  const stop = () => client.send("Page.stopScreencast");

  const collect = (collecting: boolean) => {
    state.collecting = collecting;
  };

  const lastIndex = () => state.frames.length - 1;

  const finalize = async (timeOrigin: number) => {
    await Promise.all(state.pending);
    const records = await Promise.all(
      state.frames.map(async (frame) => {
        const msSinceNavStart = Math.round(frame.epochMs - timeOrigin);
        const file = `frame-${indexLabel(frame.index)}-t${timeLabel(msSinceNavStart)}.png`;
        await rename(
          join(framesDir, `frame-${indexLabel(frame.index)}.png`),
          join(framesDir, file),
        );
        return { ...frame, file, msSinceNavStart } satisfies FrameRecord;
      }),
    );
    await writeFile(join(framesDir, "index.json"), `${JSON.stringify(records, null, 2)}\n`);
    return records;
  };

  return { start, stop, collect, lastIndex, finalize, ackErrors: state.ackErrors };
};
