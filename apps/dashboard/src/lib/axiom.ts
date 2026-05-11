import { Axiom } from "@axiomhq/js";
import { AxiomJSTransport, Logger as AxiomLogger, ConsoleTransport } from "@axiomhq/logging";
import { dev } from "$lib/utils";
import {
  PUBLIC_AXIOM_DEV_DATASET,
  PUBLIC_AXIOM_DEV_TOKEN,
  PUBLIC_AXIOM_PROD_DATASET,
  PUBLIC_AXIOM_PROD_TOKEN,
} from "$env/static/public";

const AXIOM_DATASET = dev ? PUBLIC_AXIOM_DEV_DATASET : PUBLIC_AXIOM_PROD_DATASET;
const AXIOM_TOKEN = dev ? PUBLIC_AXIOM_DEV_TOKEN : PUBLIC_AXIOM_PROD_TOKEN;

const axiom = dev
  ? undefined
  : new Axiom({
      token: AXIOM_TOKEN,
    });

export const log = new AxiomLogger({
  transports: dev
    ? [new ConsoleTransport({ prettyPrint: true })]
    : [
        new AxiomJSTransport({
          dataset: AXIOM_DATASET,
          axiom: axiom!,
        }),
      ],
});
