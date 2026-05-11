import type { Metric } from "web-vitals";
import { watch } from "runed";
import { getAbortSignal, onMount } from "svelte";
import { on } from "svelte/events";
import { onCLS, onFCP, onINP, onLCP, onTTFB } from "web-vitals";
import { log } from "$lib/axiom";

export const useLogger = () => {
  let path = $state(typeof window !== "undefined" ? window.location.pathname : "");

  $effect(() => {
    const handleLocationChange = () => {
      path = window.location.pathname;
    };

    window.addEventListener("popstate", handleLocationChange, { signal: getAbortSignal() });
    window.addEventListener("pushState", handleLocationChange, { signal: getAbortSignal() });
    window.addEventListener("replaceState", handleLocationChange, { signal: getAbortSignal() });
  });

  watch(
    () => path,
    () => () => {
      log.flush();
    },
  );

  return log;
};

export const useReportWebVitalsGeneric = (
  pushMetrics: (metric: Metric) => void,
  flushMetrics: () => void,
) => {
  onMount(() => {
    onLCP(pushMetrics);
    onCLS(pushMetrics);
    onINP(pushMetrics);
    onFCP(pushMetrics);
    onTTFB(pushMetrics);

    const off = on(document, "visibilitychange", () => flushMetrics());

    return () => off();
  });
};

const transformWebVitalsMetric = (metric: Metric): Record<string, any> => ({
  webVital: metric,
  _time: new Date().getTime(),
  source: "web-vital",
  path: window.location.pathname,
});

export const useReportWebVitals = () => {
  const sendMetrics = (metric: Metric) => {
    log.raw(transformWebVitalsMetric(metric));
  };

  const flushMetrics = () => {
    log.flush();
  };

  useReportWebVitalsGeneric(sendMetrics, flushMetrics);
};
