import { createContext } from "svelte";

interface BaselineOptions {
  circleSlug: string;
  persistedActivityId: string | null;
  teamId: string;
}

class CircleActivityVisit {
  #circleSlug: string | null = null;
  readonly #baselines = new Map<string, string | null>();
  readonly #advancing = new Map<string, string>();
  readonly #openedActivityByPostId = new Map<string, string>();

  baseline({ circleSlug, persistedActivityId, teamId }: BaselineOptions) {
    this.enterCircle(circleSlug);

    if (!this.#baselines.has(teamId)) this.#baselines.set(teamId, persistedActivityId);
    return this.#baselines.get(teamId) ?? null;
  }

  prefetchBaseline({ circleSlug, persistedActivityId, teamId }: BaselineOptions) {
    if (this.#circleSlug !== circleSlug || !this.#baselines.has(teamId)) {
      return persistedActivityId;
    }

    return this.#baselines.get(teamId) ?? null;
  }

  enterCircle(circleSlug: string) {
    if (this.#circleSlug === circleSlug) return;

    this.#clear();
    this.#circleSlug = circleSlug;
  }

  openPost({
    circleSlug,
    postId,
    throughActivityId,
  }: {
    circleSlug: string;
    postId: string;
    throughActivityId: string | null;
  }) {
    this.enterCircle(circleSlug);
    const openedActivityId = this.#openedActivityByPostId.get(postId);
    if (
      throughActivityId !== null &&
      (openedActivityId === undefined || openedActivityId < throughActivityId)
    ) {
      this.#openedActivityByPostId.set(postId, throughActivityId);
    }
  }

  hasOpenedActivity(postId: string, activityId: string) {
    const openedActivityId = this.#openedActivityByPostId.get(postId);
    return openedActivityId !== undefined && openedActivityId >= activityId;
  }

  beginAdvance(teamId: string, activityId: string) {
    const current = this.#advancing.get(teamId);
    if (current !== undefined && current >= activityId) return false;

    this.#advancing.set(teamId, activityId);
    return true;
  }

  retryAdvance(teamId: string, activityId: string) {
    if (this.#advancing.get(teamId) === activityId) this.#advancing.delete(teamId);
  }

  leaveCircleArea() {
    this.#clear();
    this.#circleSlug = null;
  }

  #clear() {
    this.#baselines.clear();
    this.#advancing.clear();
    this.#openedActivityByPostId.clear();
  }
}

const [useCircleActivityVisitContext, setCircleActivityVisit] =
  createContext<CircleActivityVisit>();

export const provideCircleActivityVisit = () => {
  const visit = createCircleActivityVisit();
  setCircleActivityVisit(visit);
  return visit;
};

export const createCircleActivityVisit = () => new CircleActivityVisit();

export { useCircleActivityVisitContext };
