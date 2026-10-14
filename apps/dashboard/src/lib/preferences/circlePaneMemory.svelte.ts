import { useAuthContext } from "$lib/components/authGuard/context";
import {
  circlePaneMemoryKey,
  type RememberedCirclePane,
  type RememberedCirclePanes,
  readRememberedCirclePanes,
  rememberedPaneFor,
  rememberedPaneKey,
  withoutRememberedPane,
  withRememberedPane,
  writeRememberedCirclePanes,
} from "$lib/preferences/circlePaneMemory";

type PanesChange = (panes: RememberedCirclePanes, teamId: string) => RememberedCirclePanes;

export class CirclePaneMemory {
  readonly #key: string;
  readonly #teamId: () => string | undefined;
  #panes = $state.raw<RememberedCirclePanes>([]);
  readonly #current = $derived.by(() => {
    const teamId = this.#teamId();

    return teamId === undefined ? undefined : rememberedPaneFor(this.#panes, teamId);
  });

  constructor(teamId: () => string | undefined) {
    this.#key = circlePaneMemoryKey(useAuthContext());
    this.#teamId = teamId;
    this.#panes = readRememberedCirclePanes(this.#key);
  }

  get ready() {
    return this.#teamId() !== undefined;
  }

  get current() {
    return this.#current;
  }

  remember = (pane: RememberedCirclePane) => {
    const current = this.#current;

    if (current !== undefined && rememberedPaneKey(current) === rememberedPaneKey(pane)) return;

    this.#write((panes, teamId) => withRememberedPane({ panes, teamId, pane }));
  };

  forget = () => {
    if (this.#current !== undefined) this.#write(withoutRememberedPane);
  };

  #write(change: PanesChange) {
    const teamId = this.#teamId();

    if (teamId === undefined) return;

    const next = change(readRememberedCirclePanes(this.#key), teamId);

    writeRememberedCirclePanes(this.#key, next);
    this.#panes = next;
  }
}
