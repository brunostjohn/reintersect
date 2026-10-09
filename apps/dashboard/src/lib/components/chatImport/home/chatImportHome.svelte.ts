import type { ChatImportRow } from "$lib/components/chatImport/types";
import type { ArchiveCircle, HomeCardDoneView } from "./types";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { useChatImportActions } from "$lib/components/chatImport/chatImportActions.svelte";
import { useChatImport } from "$lib/components/chatImport/useChatImport.svelte";
import { useChatImportFlag } from "$lib/components/chatImport/useChatImportFlag.svelte";
import {
  IMPORT_WIZARD_PATHS,
  ONBOARDING_FINISH_PATH_STORAGE_KEY,
} from "$lib/components/onboarding";
import { usePassportEligibility } from "$lib/components/passport/data/usePassportEligibility.svelte";
import { useZeroQuery } from "$lib/components/zero";
import { importStage, isTerminalView, showsHomeCard } from "./importStage";

const ARCHIVE_CIRCLE_LIMIT = 6;

export class ChatImportHomeState {
  readonly #flag = useChatImportFlag();
  readonly #import = useChatImport(() => this.#flag.flagValue);
  readonly actions = useChatImportActions();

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

  readonly #passport = usePassportEligibility(() => this.#doneView !== null);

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

  get passportEligible() {
    return this.#passport.eligible;
  }

  dismiss() {
    if (this.#row && this.#view && isTerminalView(this.#view)) this.actions.dismiss(this.#row.id);
  }

  startOver({ id, source, provider }: ChatImportRow) {
    sessionStorage.setItem(ONBOARDING_FINISH_PATH_STORAGE_KEY, resolve("/"));
    this.actions.startOver(id, {
      provider,
      method: source,
      returnTo: `${resolve(IMPORT_WIZARD_PATHS[provider])}?from=settings`,
    });
  }

  addBotAgain({ id }: ChatImportRow) {
    sessionStorage.setItem(ONBOARDING_FINISH_PATH_STORAGE_KEY, resolve("/"));
    this.actions.reconnectDiscord(id, `${resolve(IMPORT_WIZARD_PATHS.discord)}?from=settings`);
  }

  uploadNewExport({ provider }: ChatImportRow) {
    sessionStorage.setItem(ONBOARDING_FINISH_PATH_STORAGE_KEY, resolve("/"));
    void goto(`${resolve(IMPORT_WIZARD_PATHS[provider])}?from=settings&step=connect`);
  }
}

export const useChatImportHome = () => new ChatImportHomeState();
