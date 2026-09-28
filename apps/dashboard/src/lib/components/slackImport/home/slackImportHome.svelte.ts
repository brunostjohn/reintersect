import type { SlackImportRow } from "$lib/components/slackImport/types";
import type { ArchiveCircle, HomeCardDoneView } from "./types";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { resolve } from "$app/paths";
import { ONBOARDING_FINISH_PATH_STORAGE_KEY } from "$lib/components/onboarding";
import { useSlackImportActions } from "$lib/components/slackImport/slackImportActions.svelte";
import { useSlackImport } from "$lib/components/slackImport/useSlackImport.svelte";
import { useSlackImportFlag } from "$lib/components/slackImport/useSlackImportFlag.svelte";
import { useZeroQuery } from "$lib/components/zero";
import { importStage, isTerminalView, showsHomeCard } from "./importStage";

const ARCHIVE_CIRCLE_LIMIT = 6;

export class SlackImportHomeState {
  readonly #flag = useSlackImportFlag();
  readonly #import = useSlackImport(() => this.#flag.flagValue);
  readonly actions = useSlackImportActions();

  readonly #row = $derived(
    this.#flag.flagValue && showsHomeCard(this.#import.current) ? this.#import.current : null,
  );
  readonly #view = $derived(this.#row ? importStage(this.#row) : null);
  readonly #doneView = $derived<HomeCardDoneView | null>(
    this.#view?.kind === "done" ? this.#view : null,
  );

  readonly #archiveTeamIds = $derived(
    Array.filterMap(this.#row?.groups ?? [], (group) =>
      group.confirmed &&
      group.teamId !== null &&
      Array.some(group.channels, (channel) => channel.messagesImported > 0)
        ? Option.some(group.teamId)
        : Option.none(),
    ),
  );
  readonly #circlesQuery = useZeroQuery(() =>
    this.#doneView && this.#archiveTeamIds.length > 0 ? queries.circles.myCircles() : undefined,
  );
  readonly #archiveCircles = $derived<ReadonlyArray<ArchiveCircle>>(
    Array.filterMap(this.#circlesQuery.current ?? [], ({ team }) =>
      team && Array.contains(this.#archiveTeamIds, team.id)
        ? Option.some({ id: team.id, slug: team.slug, name: team.name, emoji: team.emoji })
        : Option.none(),
    ).slice(0, ARCHIVE_CIRCLE_LIMIT),
  );

  get row() {
    return this.#row;
  }

  get view() {
    return this.#view;
  }

  get doneView() {
    return this.#doneView;
  }

  get archiveCircles() {
    return this.#archiveCircles;
  }

  dismiss() {
    if (this.#row && this.#view && isTerminalView(this.#view)) this.actions.dismiss(this.#row.id);
  }

  startOver({ id, source }: SlackImportRow) {
    sessionStorage.setItem(ONBOARDING_FINISH_PATH_STORAGE_KEY, resolve("/"));
    this.actions.startOver(id, {
      method: source,
      returnTo: `${resolve("/onboarding/slack")}?from=settings`,
    });
  }
}

export const useSlackImportHome = () => new SlackImportHomeState();
