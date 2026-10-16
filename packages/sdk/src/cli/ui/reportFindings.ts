import type { CheckReport } from "./types";
import { Effect } from "effect";
import { CliCheckFailedError } from "#cli/errors";
import { CliOutput } from "./output";
import { countFindings } from "./plainText";

export const reportFindings = Effect.fn("cli.check.report")(function* (report: CheckReport) {
  const output = yield* CliOutput;

  const { errors } = countFindings(report);

  yield* output.findings(report);

  if (errors > 0) return yield* new CliCheckFailedError({ errors });
});
