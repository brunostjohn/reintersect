import type { HarnessStep, HarnessStepPart } from "./types";
import { Option, Predicate } from "effect";
import { useDisclosure } from "$lib/components/agents/disclosure";
import { createCollapsiblePresence } from "$lib/components/agents/parts/collapsiblePresence.svelte";
import {
  useChainItemDetail,
  useChainItemDetailPrefetch,
} from "$lib/components/agents/parts/itemDetail";
import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";

interface HarnessStepDetailOptions<Step extends HarnessStep> {
  readonly part: HarnessStepPart;
  readonly step: Step;
  readonly partIndex: number;
  readonly disclosureKey: string | undefined;
  readonly loads?: boolean;
  readonly summarizes?: boolean;
}

const isHarnessStepPart = (part: unknown): part is HarnessStepPart =>
  Predicate.isRecord(part) && part.type === "harness-step";

const isStepOf = <Step extends HarnessStep>(
  candidate: HarnessStep,
  step: Step,
): candidate is Step => candidate.kind === step.kind;

export const useHarnessStepDetail = <Step extends HarnessStep>(
  getOptions: () => HarnessStepDetailOptions<Step>,
) => {
  const options = $derived(getOptions());
  const disclosure = useDisclosure(() => options.disclosureKey);
  const intent = usePrefetchIntent();

  const needsDetail = $derived(options.part.hasDetail === true && options.loads !== false);
  const wantOpen = $derived(disclosure.intent ?? false);
  const presence = createCollapsiblePresence(() => wantOpen);
  const detail = useChainItemDetail(() => ({
    partIndex: options.partIndex,
    enabled: needsDetail && (wantOpen || presence.present),
  }));

  useChainItemDetailPrefetch(() => ({
    partIndex: options.partIndex,
    active: needsDetail && intent.active,
  }));

  const summary = $derived(options.summarizes === true ? detail.stored : undefined);
  const summaryPart = $derived(
    Option.getOrUndefined(Option.liftPredicate(summary?.part, isHarnessStepPart)),
  );
  const loaded = $derived(isHarnessStepPart(detail.part) ? detail.part : summaryPart);
  const step = $derived(
    loaded !== undefined && isStepOf(loaded.step, options.step) ? loaded.step : options.step,
  );
  const summarized = $derived(summaryPart !== undefined);
  const loading = $derived(detail.status === "loading");
  const failed = $derived(detail.status === "error");

  return {
    get part() {
      return loaded ?? options.part;
    },
    get step() {
      return step;
    },
    get pending() {
      return needsDetail && loaded === undefined;
    },
    get open() {
      return wantOpen && (summarized || !(loading || failed));
    },
    get busy() {
      return wantOpen && loading;
    },
    get failed() {
      return wantOpen && failed && !summarized;
    },
    get storedStatus() {
      return wantOpen && summarized ? summary?.status : undefined;
    },
    toggle: () => disclosure.set(!wantOpen),
    retry: detail.retry,
    attach: intent.attach,
  };
};
