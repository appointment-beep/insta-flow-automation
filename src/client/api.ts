import type {
  AdminCustomerSummary,
  AuthUser,
  AutomationLog,
  AutomationRule,
  Contact,
  CreateRuleInput,
  InstagramMediaItem,
  OverviewStats,
  PlatformOAuthSettings,
  PublicSettings,
  TriggerType,
  UserPlan,
  UserRole,
} from "../shared/types";

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  me: () => apiFetch<{ user: AuthUser | null }>("/api/auth/me"),
  register: (payload: {
    name: string;
    businessName: string;
    email: string;
    password: string;
  }) =>
    apiFetch<{ user: AuthUser; token: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    apiFetch<{ user: AuthUser; token: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  logout: () => apiFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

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
    onboardingCompleted?: boolean;
  }) =>
    apiFetch<PublicSettings>("/api/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  startInstagramOAuth: () => apiFetch<{ url: string }>("/api/oauth/instagram/start"),
  disconnectInstagram: () =>
    apiFetch<{ ok: boolean }>("/api/instagram/disconnect", { method: "POST" }),
  quickConnectInstagram: (payload: { accessToken: string; igAccountId?: string }) =>
    apiFetch<{ ok: boolean; account: { id: string; username?: string; name?: string } }>(
      "/api/instagram/quick-connect",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  completeOnboarding: (payload: {
    goLive?: boolean;
    ctaUrl?: string;
    targetMediaId?: string;
    targetMediaLabel?: string;
  }) =>
    apiFetch<PublicSettings>("/api/onboarding/complete", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  testInstagram: () =>
    apiFetch<{ ok: boolean; account?: { id: string; username?: string; name?: string } }>(
      "/api/instagram/test",
      { method: "POST" }
    ),
  fetchMedia: () =>
    apiFetch<{
      media: InstagramMediaItem[];
      connected: boolean;
    }>("/api/instagram/media"),

  listCustomers: () =>
    apiFetch<{ customers: AdminCustomerSummary[] }>("/api/admin/customers"),
  updateCustomer: (id: string, patch: { plan?: UserPlan; role?: UserRole }) =>
    apiFetch<{ customer: AuthUser }>(`/api/admin/customers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  getPlatformOAuth: () =>
    apiFetch<PlatformOAuthSettings>("/api/admin/platform-oauth"),
  updatePlatformOAuth: (payload: {
    metaAppId?: string;
    metaAppSecret?: string;
    metaLoginConfigId?: string;
    metaVerifyToken?: string;
  }) =>
    apiFetch<PlatformOAuthSettings>("/api/admin/platform-oauth", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
};
