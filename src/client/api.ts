import type {
  AutomationLog,
  AutomationRule,
  Contact,
  CreateRuleInput,
  OverviewStats,
  PublicSettings,
  TriggerType,
} from "../shared/types";

const ADMIN_KEY_STORAGE = "instaflow_admin_key";

export function getStoredAdminKey(): string {
  return localStorage.getItem(ADMIN_KEY_STORAGE) || "";
}

export function setStoredAdminKey(key: string): void {
  if (key) {
    localStorage.setItem(ADMIN_KEY_STORAGE, key);
  } else {
    localStorage.removeItem(ADMIN_KEY_STORAGE);
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const adminKey = getStoredAdminKey();
  const headers = new Headers(init?.headers);
  if (adminKey) {
    headers.set("x-admin-key", adminKey);
  }
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  authStatus: () =>
    apiFetch<{ authRequired: boolean; authenticated: boolean }>("/api/auth/status"),
  login: (adminKey: string) =>
    apiFetch<{ ok: boolean; authRequired: boolean }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ adminKey }),
    }),
  getStats: () => apiFetch<OverviewStats>("/api/stats"),
  listRules: () => apiFetch<{ rules: AutomationRule[] }>("/api/rules"),
  createRule: (input: CreateRuleInput) =>
    apiFetch<{ rule: AutomationRule }>("/api/rules", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateRule: (id: string, patch: Partial<CreateRuleInput>) =>
    apiFetch<{ rule: AutomationRule }>(`/api/rules/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  duplicateRule: (id: string) =>
    apiFetch<{ rule: AutomationRule }>(`/api/rules/${id}/duplicate`, {
      method: "POST",
    }),
  deleteRule: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/rules/${id}`, { method: "DELETE" }),
  listLogs: (params?: { status?: string; eventType?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.eventType) qs.set("eventType", params.eventType);
    if (params?.search) qs.set("search", params.search);
    const query = qs.toString();
    return apiFetch<{ logs: AutomationLog[] }>(`/api/logs${query ? `?${query}` : ""}`);
  },
  clearLogs: () => apiFetch<{ ok: boolean }>("/api/logs", { method: "DELETE" }),
  listContacts: (search?: string) => {
    const qs = search ? `?search=${encodeURIComponent(search)}` : "";
    return apiFetch<{ contacts: Contact[] }>(`/api/contacts${qs}`);
  },
  simulate: (payload: {
    eventType: TriggerType;
    username: string;
    text: string;
    mediaId?: string;
    bypassCooldown?: boolean;
  }) =>
    apiFetch<{ log: AutomationLog }>("/api/simulate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getSettings: () => apiFetch<PublicSettings>("/api/settings"),
  updateSettings: (payload: {
    automationMode?: "live" | "dry_run";
    igAccountId?: string;
    igUsername?: string;
    metaVerifyToken?: string;
    metaAppSecret?: string;
    igAccessToken?: string;
    dashboardAdminKey?: string;
  }) =>
    apiFetch<PublicSettings>("/api/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  testInstagram: () =>
    apiFetch<{ ok: boolean; account?: { id: string; username?: string; name?: string } }>(
      "/api/instagram/test",
      { method: "POST" }
    ),
  fetchMedia: () =>
    apiFetch<{
      media: Array<{ id: string; caption?: string; media_type?: string; permalink?: string }>;
      connected: boolean;
    }>("/api/instagram/media"),
};
