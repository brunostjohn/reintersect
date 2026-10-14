import { IsPhone } from "@reintersect/ui";
import { Schema } from "effect";
import { PersistedState } from "runed";
import { pushState } from "$app/navigation";
import { page } from "$app/state";
import { analytics } from "$lib/analytics";
import { useAuthContext } from "$lib/components/authGuard/context";

export const DM_CONTEXT_STORAGE_PREFIX = "reintersect::preferences::dm-context-panel";

export const DM_CONTEXT_DEFAULT_PERCENT = 38;

export const DM_CONTEXT_MIN_PERCENT = 24;

export const DM_CONTEXT_MAX_PERCENT = 60;

export const dmContextStorageKey = (userId: string) => `${DM_CONTEXT_STORAGE_PREFIX}::${userId}`;

export const clampDmContextSize = (size: number) =>
  Number.isFinite(size)
    ? Math.min(DM_CONTEXT_MAX_PERCENT, Math.max(DM_CONTEXT_MIN_PERCENT, size))
    : DM_CONTEXT_DEFAULT_PERCENT;

const StoredContextSchema = Schema.Struct({
  open: Schema.optional(Schema.Boolean),
  size: Schema.optional(Schema.Number),
});

type StoredContext = typeof StoredContextSchema.Type;

const isStoredContext = Schema.is(StoredContextSchema);

class DmContextOpen {
  readonly #stored: PersistedState<unknown>;
  readonly #isPhone = new IsPhone();

  constructor(userId: string) {
    this.#stored = new PersistedState<unknown>(dmContextStorageKey(userId), {});
  }

  #read(): StoredContext {
    const stored = this.#stored.current;

    return isStoredContext(stored) ? stored : {};
  }

  #write(next: StoredContext) {
    this.#stored.current = { ...this.#read(), ...next };
  }

  get open() {
    return this.#isPhone.current ? page.state.dmContext === true : this.#read().open === true;
  }

  get size() {
    return clampDmContextSize(this.#read().size ?? DM_CONTEXT_DEFAULT_PERCENT);
  }

  setSize = (size: number) => {
    const next = clampDmContextSize(size);

    if (next !== this.size) this.#write({ size: next });
  };

  show = () => {
    if (this.open) return;

    const phone = this.#isPhone.current;

    if (phone) pushState("", { ...page.state, dmContext: true });
    else this.#write({ open: true });

    analytics.capture("dm_context_panel_opened", { placement: phone ? "drawer" : "side" });
  };

  close = () => {
    if (!this.open) return;

    if (this.#isPhone.current) history.back();
    else this.#write({ open: false });
  };

  toggle = () => {
    if (this.open) this.close();
    else this.show();
  };
}

export const useDmContextOpen = () => new DmContextOpen(useAuthContext().userId);
