interface ComposioToolkitCategory {
  id: string;
  name: string;
}

export interface ComposioToolkitItem {
  slug: string;
  name: string;
  type?: string;
  no_auth?: boolean;
  is_local_toolkit?: boolean;
  meta?: {
    description?: string;
    categories?: readonly ComposioToolkitCategory[];
  };
}

export interface ComposioToolkitPage {
  items: readonly ComposioToolkitItem[];
  next_cursor?: string | null;
}

export type CatalogFetch = typeof globalThis.fetch;
