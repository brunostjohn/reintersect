export interface AuthConfigDeleteResponse {
  revoke_job_id?: string;
}

export interface ConnectedAccountDeleteResponse {
  success: boolean;
  revoke_job_id?: string;
}

export interface ConnectedAccountPatchResponse {
  id: string;
  status: string;
  success: boolean;
}

export interface ConnectedAccountRefreshResponse {
  id: string;
  redirect_url: string | null;
  status: "INITIALIZING" | "INITIATED" | "ACTIVE" | "FAILED" | "EXPIRED" | "INACTIVE" | "REVOKED";
}

export interface ConnectedAccountUpdateStatusResponse {
  success: boolean;
}

export interface ToolkitListCategory {
  id: string;
  name: string;
}

export interface ToolkitListMeta {
  categories: ToolkitListCategory[];
  created_at: string;
  description: string;
  logo: string;
  tools_count: number;
  triggers_count: number;
  updated_at: string;
  version: string;
  app_url?: string | null;
}

export interface ToolkitListItem {
  deprecated: { toolkitId: string };
  is_local_toolkit: boolean;
  meta: ToolkitListMeta;
  name: string;
  slug: string;
  type: "native" | "custom";
  auth_guide_url?: string | null;
  auth_schemes?: string[];
  composio_managed_auth_schemes?: string[];
  no_auth?: boolean;
}

export interface ToolkitListResponse {
  current_page: number;
  items: ToolkitListItem[];
  total_items: number;
  total_pages: number;
  next_cursor?: string | null;
}

export interface ToolGetInputResponse {
  arguments?: Record<string, unknown>;
  error?: string;
}

export interface ToolProxyBinaryData {
  content_type: string;
  size: number;
  url: string;
  expires_at?: string;
}

export interface ToolProxyResponse {
  status: number;
  binary_data?: ToolProxyBinaryData;
  data?: unknown;
  headers?: Record<string, string>;
}
