/// <reference types="node" />
import { parseArgs } from "node:util";
import { CAPTURE_ARGS, resolveOptions, runCapture } from "./load-capture/index.ts";

const { values } = parseArgs({ options: CAPTURE_ARGS });
const options = resolveOptions(values);

const runs = await runCapture(options);
const clsValues = runs.map((run) => run.summary.cls.total).sort((left, right) => left - right);

console.log(
  `${runs.length} run(s) in ${options.out}, median cls ${clsValues[Math.floor(clsValues.length / 2)]}`,
);
