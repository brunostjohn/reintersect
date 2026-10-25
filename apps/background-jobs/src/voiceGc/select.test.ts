import { describe, expect, it } from "@effect/vitest";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Option } from "effect";
import {
  EVAL_SPOOL,
  orphanCandidateClips,
  ROOM_SPOOL,
  spooledCallId,
  staleSpoolKeys,
} from "./select.ts";

const NOW_MS = Date.parse("2026-10-23T12:00:00.000Z");

const HOUR_MS = 3_600_000;

describe("voice storage GC selection", () => {
  it("reads the call from buffer, refine and eval keys, each under its own spool", () => {
    expect(spooledCallId(ROOM_SPOOL, "voice/buffers/call-1/TR_a/3.pcm")).toEqual(
      Option.some("call-1"),
    );
    expect(spooledCallId(ROOM_SPOOL, "voice/refine/call-1/TR_a.wav")).toEqual(
      Option.some("call-1"),
    );
    expect(spooledCallId(ROOM_SPOOL, "voice/eval/call-1/member%3Ax/0-0-60000.pcm")).toEqual(
      Option.none(),
    );
    expect(spooledCallId(EVAL_SPOOL, "voice/eval/call-1/member%3Ax/0-0-60000.pcm")).toEqual(
      Option.some("call-1"),
    );
  });

  it("deletes spools of calls that ended over two hours ago or no longer exist", () => {
    const keys = [
      "voice/buffers/old/TR_a/0.pcm",
      "voice/buffers/recent/TR_a/0.pcm",
      "voice/buffers/live/TR_a/0.pcm",
      "voice/refine/gone/TR_a.wav",
    ];

    expect(
      staleSpoolKeys({
        spool: ROOM_SPOOL,
        keys,
        nowMs: NOW_MS,
        calls: [
          { id: "old", status: "ended", endedAt: new Date(NOW_MS - 3 * HOUR_MS) },
          { id: "recent", status: "ended", endedAt: new Date(NOW_MS - 30 * 60_000) },
          { id: "live", status: "live", endedAt: null },
        ],
      }),
    ).toEqual(["voice/buffers/old/TR_a/0.pcm", "voice/refine/gone/TR_a.wav"]);
  });

  it("keeps eval captures for 14 days after the call ends", () => {
    const keys = [
      "voice/eval/old/member%3Ax/0-0-60000.pcm",
      "voice/eval/recent/member%3Ax/0-0-60000.pcm",
      "voice/eval/gone/member%3Ax/0-0-60000.pcm",
    ];

    expect(
      staleSpoolKeys({
        spool: EVAL_SPOOL,
        keys,
        nowMs: NOW_MS,
        calls: [
          { id: "old", status: "ended", endedAt: new Date(NOW_MS - 15 * 24 * HOUR_MS) },
          { id: "recent", status: "ended", endedAt: new Date(NOW_MS - 3 * 24 * HOUR_MS) },
        ],
      }),
    ).toEqual([
      "voice/eval/old/member%3Ax/0-0-60000.pcm",
      "voice/eval/gone/member%3Ax/0-0-60000.pcm",
    ]);
  });

  it("checks only clips uploaded over an hour ago whose key carries the upload time", () => {
    const old = `voice/clips/org-1/${createUlid(NOW_MS - 2 * HOUR_MS)}.wav`;
    const fresh = `voice/clips/org-1/${createUlid(NOW_MS - 10 * 60_000)}.wav`;

    expect(
      Array.map(
        orphanCandidateClips({ keys: [old, fresh, "voice/clips/org-1/legacy.wav"], nowMs: NOW_MS }),
        ({ organizationId, clipKey }) => ({ organizationId, clipKey }),
      ),
    ).toEqual([{ organizationId: "org-1", clipKey: old }]);
  });
});
