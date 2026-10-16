import type { AppSignatureFailure } from "./errors";
import { createHmac } from "node:crypto";
import { Headers } from "@effect/platform";
import { Array, Duration, Either, Option, String } from "effect";
import { constantTimeEquals } from "#utils/constantTimeEquals";
import { APP_SIGNATURE_TOLERANCE } from "./constants";

interface TimestampCheckOptions {
  readonly timestamp: string;
  readonly nowMs: number;
}

export const requiredHeader = (headers: Headers.Headers, name: string) =>
  Headers.get(headers, name).pipe(Option.filter(String.isNonEmpty));

export const hmacSha256 = (key: Buffer, content: string) =>
  createHmac("sha256", key).update(content, "utf8").digest();

export const matchesAnyDigest = (expected: ReadonlyArray<Buffer>, offered: ReadonlyArray<Buffer>) =>
  Array.some(offered, (candidate) =>
    Array.some(expected, (digest) => constantTimeEquals(candidate, digest)),
  );

export const checkTimestamp = ({
  timestamp,
  nowMs,
}: TimestampCheckOptions): Either.Either<number, AppSignatureFailure> => {
  if (!/^[0-9]{1,12}$/.test(timestamp)) return Either.left("InvalidTimestamp");

  const seconds = Number(timestamp);

  return Math.abs(nowMs - seconds * 1000) > Duration.toMillis(APP_SIGNATURE_TOLERANCE)
    ? Either.left("TimestampOutsideTolerance")
    : Either.right(seconds);
};
