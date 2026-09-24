import { MutableRef } from "effect";

const activeJobs = MutableRef.make(0);

export const activeJobCount = () => MutableRef.get(activeJobs);

export const trackActiveJob =
  <Args extends ReadonlyArray<unknown>, Result>(processJob: (...args: Args) => Promise<Result>) =>
  async (...args: Args) => {
    MutableRef.increment(activeJobs);

    try {
      return await processJob(...args);
    } finally {
      MutableRef.decrement(activeJobs);
    }
  };
