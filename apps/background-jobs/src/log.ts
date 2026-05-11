import { Axiom } from "@axiomhq/js";
import { AxiomJSTransport, Logger as AxiomLogger, ConsoleTransport } from "@axiomhq/logging";
import { dev } from "@reintersect/effect/utils";
import { env } from "@/env";

const axiom = dev
  ? undefined
  : new Axiom({
      token: env.AXIOM_TOKEN,
    });

export const log = new AxiomLogger({
  transports: dev
    ? [new ConsoleTransport({ prettyPrint: true })]
    : [
        new AxiomJSTransport({
          dataset: env.AXIOM_DATASET,
          axiom: axiom!,
        }),
        new ConsoleTransport({
          prettyPrint: false,
        }),
      ],
});
