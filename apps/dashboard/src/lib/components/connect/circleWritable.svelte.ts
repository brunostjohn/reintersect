import { getContext, setContext } from "svelte";

const CIRCLE_WRITABLE_KEY = Symbol("circleWritable");

type CircleWritableSource = () => boolean;

export const provideCircleWritable = (writable: CircleWritableSource) => {
  setContext(CIRCLE_WRITABLE_KEY, writable);
};

export const useCircleWritable = () => {
  const writable = getContext<CircleWritableSource | undefined>(CIRCLE_WRITABLE_KEY);

  return {
    get current() {
      return writable?.() ?? true;
    },
  };
};
