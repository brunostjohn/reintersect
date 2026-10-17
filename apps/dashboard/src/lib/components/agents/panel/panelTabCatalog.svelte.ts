import type { ConversationType } from "@reintersect/database/browser";
import type { PanelTabKind } from "./tabKinds.ts";
import type { AppTabState, PanelTabRecord, PanelTabRow } from "./types.ts";
import {
  NO_APP_TAB,
  panelCapabilitiesOf,
  restoredTabCapabilities,
  withAppTabTitle,
} from "./panelCapabilities";
import { isPanelTabKind, MENU_PANEL_TAB_KIND_LIST, panelTabKindAvailable } from "./tabKinds.ts";

export interface PanelTabCatalogOptions {
  readonly conversationType: () => ConversationType;
  readonly activityEnabled: () => boolean;
  readonly appTab?: () => AppTabState;
}

const NO_TABS: ReadonlyArray<PanelTabRow> = [];

export class PanelTabCatalog {
  readonly #options: PanelTabCatalogOptions;
  readonly #appTab = $derived.by(() => this.#options.appTab?.() ?? NO_APP_TAB);
  readonly #capabilities = $derived.by(() =>
    panelCapabilitiesOf({
      conversationType: this.#options.conversationType(),
      activity: this.#options.activityEnabled(),
      appTab: this.#appTab,
    }),
  );
  readonly #restoredCapabilities = $derived.by(() =>
    restoredTabCapabilities(this.#capabilities, this.#appTab),
  );
  readonly #menuKinds = $derived.by(() =>
    MENU_PANEL_TAB_KIND_LIST.filter(({ kind }) => panelTabKindAvailable(kind, this.#capabilities)),
  );

  constructor(options: PanelTabCatalogOptions) {
    this.#options = options;
  }

  get menuKinds() {
    return this.#menuKinds;
  }

  offers = (kind: PanelTabKind) => panelTabKindAvailable(kind, this.#capabilities);

  restoredTabs = (rows: ReadonlyArray<PanelTabRecord> | undefined) =>
    rows
      ?.filter(
        (row): row is PanelTabRow =>
          isPanelTabKind(row.kind) && panelTabKindAvailable(row.kind, this.#restoredCapabilities),
      )
      .map((row) => withAppTabTitle(row, this.#appTab)) ?? NO_TABS;
}
