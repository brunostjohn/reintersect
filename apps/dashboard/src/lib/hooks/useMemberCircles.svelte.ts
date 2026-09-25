import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

class MemberCirclesStore {
  #circlesQuery;
  #current;

  constructor() {
    this.#circlesQuery = useZeroQuery(() => queries.circles.myCircles());
    this.#current = $derived(
      this.#circlesQuery.current
        .flatMap(({ team }) =>
          team
            ? [
                {
                  emoji: team.emoji,
                  name: team.name,
                  slug: team.slug,
                  visibility: team.visibility,
                },
              ]
            : [],
        )
        .toSorted((a, b) => a.name.localeCompare(b.name)),
    );
  }

  get current() {
    return this.#current;
  }
}

export const useMemberCircles = () => new MemberCirclesStore();
