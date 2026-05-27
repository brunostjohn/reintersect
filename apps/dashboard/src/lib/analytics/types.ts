export type AnalyticsPropertyValue =
  | string
  | number
  | boolean
  | null
  | Date
  | readonly AnalyticsPropertyValue[]
  | { readonly [key: string]: AnalyticsPropertyValue | undefined }
  | undefined;

export interface AnalyticsSpecialProperties {
  $set?: Record<string, AnalyticsPropertyValue>;
  $set_once?: Record<string, AnalyticsPropertyValue>;
}

export type ComposerEntrypoint =
  | "keyboard_shortcut"
  | "home_post_box"
  | "circle_post_box"
  | "circle_topbar"
  | "sidebar"
  | "unknown";

export type ReactionAction = "add" | "remove";

export type ReactionSource = "reaction_chip" | "reaction_picker";

export type SearchFilter = "everything" | "conversations" | "people" | "circles";

export interface FrontendAnalyticsEventProperties {
  composer_opened: {
    entrypoint: ComposerEntrypoint;
    circle_id?: string;
  };
  composer_abandoned: {
    circle_id?: string;
  };
  post_create_failed: {
    circle_id?: string;
  };
  post_reaction_selected: {
    post_id: string;
    circle_id?: string;
    emoji: string;
    action: ReactionAction;
    source: ReactionSource;
  };
  comment_reaction_selected: {
    comment_id: string;
    post_id?: string;
    circle_id?: string;
    emoji: string;
    action: ReactionAction;
    source: ReactionSource;
  };
  search_performed: {
    query_length: number;
    filter: SearchFilter;
    result_count: number;
  };
}

export type FrontendAnalyticsEvent = keyof FrontendAnalyticsEventProperties;

export type FrontendAnalyticsProperties<E extends FrontendAnalyticsEvent> =
  FrontendAnalyticsEventProperties[E] & AnalyticsSpecialProperties;

type RequiredKeys<T> = {
  [K in keyof T]-?: Record<string, never> extends Pick<T, K> ? never : K;
}[keyof T];

export type CaptureArgs<E extends FrontendAnalyticsEvent> =
  RequiredKeys<FrontendAnalyticsEventProperties[E]> extends never
    ? [properties?: FrontendAnalyticsProperties<E>]
    : [properties: FrontendAnalyticsProperties<E>];

export interface FrontendAnalyticsContext {
  userId?: string;
  workspaceId?: string;
  memberId?: string;
}

export type NormalizedAnalyticsValue =
  | string
  | number
  | boolean
  | null
  | NormalizedAnalyticsValue[]
  | { [key: string]: NormalizedAnalyticsValue };
