import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  Bot,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  ExternalLink,
  Filter,
  Instagram,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Send,
  Settings as SettingsIcon,
  Sparkles,
  Trash2,
  Users,
  Zap,
} from "lucide-react";
import type {
  AdminCustomerSummary,
  AuthUser,
  AutomationLog,
  AutomationRule,
  Contact,
  CreateRuleInput,
  OverviewStats,
  PlatformOAuthSettings,
  PublicSettings,
  TriggerType,
  UserPlan,
} from "../shared/types";
import { api } from "./api";
import { AuthScreen } from "./components/AuthScreen";
import { QuickSetupWizard } from "./components/QuickSetupWizard";
import { RuleModal } from "./components/RuleModal";
import { SimulatorPanel } from "./components/SimulatorPanel";

type TabId =
  | "setup"
  | "overview"
  | "rules"
  | "simulator"
  | "logs"
  | "contacts"
  | "settings"
  | "admin";

const STATUS_BADGE: Record<string, string> = {
  sent: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  simulated: "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30",
  cooldown: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  skipped: "bg-slate-700/40 text-slate-300 border-slate-600/40",
  failed: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};

const TRIGGER_LABEL: Record<TriggerType, string> = {
  comment: "Comment",
  dm: "Direct DM",
  story_reply: "Story Reply",
};

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [tab, setTab] = useState<TabId>("overview");

  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [logs, setLogs] = useState<AutomationLog[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [customers, setCustomers] = useState<AdminCustomerSummary[]>([]);
  const [platformOAuth, setPlatformOAuth] = useState<PlatformOAuthSettings | null>(null);
  const [platformForm, setPlatformForm] = useState({
    metaAppId: "",
    metaAppSecret: "",
    metaLoginConfigId: "",
    metaVerifyToken: "",
  });
  const [platformNotice, setPlatformNotice] = useState<string | null>(null);
  const [savingPlatform, setSavingPlatform] = useState(false);

  const [loading, setLoading] = useState(true);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  // Rule modal & filters
  const [editingRule, setEditingRule] = useState<AutomationRule | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [ruleFilter, setRuleFilter] = useState<"all" | TriggerType>("all");

  // Logs & contacts filters
  const [logStatus, setLogStatus] = useState("all");
  const [logType, setLogType] = useState("all");
  const [logSearch, setLogSearch] = useState("");
  const [contactSearch, setContactSearch] = useState("");

  // Settings form state
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [settingsForm, setSettingsForm] = useState({
    automationMode: "dry_run" as "live" | "dry_run",
    igAccountId: "",
    igUsername: "",
    metaVerifyToken: "",
    metaAppSecret: "",
    igAccessToken: "",
  });
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingIg, setTestingIg] = useState(false);

  const loadAll = useCallback(
    async (activeUser: AuthUser | null) => {
      if (!activeUser) return;
      setBannerError(null);
      try {
        const [statsRes, rulesRes, logsRes, contactsRes, settingsRes] =
          await Promise.all([
            api.getStats(),
            api.listRules(),
            api.listLogs({ status: logStatus, eventType: logType, search: logSearch }),
            api.listContacts(contactSearch),
            api.getSettings(),
          ]);

        setStats(statsRes);
        setRules(rulesRes.rules);
        setLogs(logsRes.logs);
        setContacts(contactsRes.contacts);
        setSettings(settingsRes);
        setSettingsForm((prev) => ({
          ...prev,
          automationMode: settingsRes.automationMode,
          igAccountId: settingsRes.igAccountId,
          igUsername: settingsRes.igUsername,
        }));

        if (activeUser.role === "admin") {
          const [adminRes, platformRes] = await Promise.all([
            api.listCustomers(),
            api.getPlatformOAuth(),
          ]);
          setCustomers(adminRes.customers);
          setPlatformOAuth(platformRes);
          setPlatformForm((prev) => ({
            ...prev,
            metaAppId: platformRes.metaAppId,
            metaLoginConfigId: platformRes.metaLoginConfigId,
            metaVerifyToken: platformRes.metaVerifyToken,
          }));
        }
      } catch (err) {
        setBannerError(
          err instanceof Error ? err.message : "Failed to load dashboard data"
        );
      } finally {
        setLoading(false);
      }
    },
    [logStatus, logType, logSearch, contactSearch]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthErr = params.get("oauth_error");
    const connected = params.get("connected");
    if (oauthErr) {
      setBannerError(`Instagram Login error: ${oauthErr}`);
      window.history.replaceState({}, "", "/");
    } else if (connected === "1") {
      setTab("setup");
      window.history.replaceState({}, "", "/");
    }

    api
      .me()
      .then((res) => {
        setUser(res.user);
        setAuthChecked(true);
        if (res.user) {
          void loadAll(res.user);
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        setAuthChecked(true);
        setLoading(false);
      });
  }, [loadAll]);

  // Auto-guide brand new customers to Quick Setup if onboarding isn't completed yet
  useEffect(() => {
    if (settings && !settings.onboardingCompleted && tab === "overview") {
      setTab("setup");
    }
  }, [settings]);

  async function handleAuthenticated(nextUser: AuthUser) {
    setUser(nextUser);
    setLoading(true);
    await loadAll(nextUser);
    setTab("setup");
  }

  async function handleLogout() {
    await api.logout().catch(() => undefined);
    setUser(null);
    setSettings(null);
    setRules([]);
    setLogs([]);
    setContacts([]);
    setStats(null);
    setCustomers([]);
  }

  async function handleSaveRule(input: CreateRuleInput, existingId?: string) {
    if (existingId) {
      await api.updateRule(existingId, input);
    } else {
      await api.createRule(input);
    }
    await loadAll(user);
  }

  async function handleToggleRule(rule: AutomationRule) {
    await api.updateRule(rule.id, { isActive: !rule.isActive });
    await loadAll(user);
  }

  async function handleDuplicateRule(id: string) {
    await api.duplicateRule(id);
    await loadAll(user);
  }

  async function handleDeleteRule(id: string) {
    await api.deleteRule(id);
    await loadAll(user);
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsNotice(null);
    try {
      const updated = await api.updateSettings(settingsForm);
      setSettings(updated);
      setSettingsForm((prev) => ({
        ...prev,
        metaVerifyToken: "",
        metaAppSecret: "",
        igAccessToken: "",
      }));
      setSettingsNotice("Settings saved.");
    } catch (err) {
      setSettingsNotice(
        err instanceof Error ? err.message : "Failed to save settings"
      );
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleTestInstagram() {
    setTestingIg(true);
    setSettingsNotice(null);
    try {
      const res = await api.testInstagram();
      setSettingsNotice(
        `Connected to @${res.account?.username || res.account?.name || res.account?.id}!`
      );
      await loadAll(user);
    } catch (err) {
      setSettingsNotice(
        err instanceof Error ? err.message : "Connection test failed"
      );
    } finally {
      setTestingIg(false);
    }
  }

  const customerWebhookUrl =
    typeof window !== "undefined" && settings
      ? `${window.location.origin}${settings.webhookPath}`
      : "/api/webhooks/instagram";

  function copyWebhookUrl() {
    navigator.clipboard?.writeText(customerWebhookUrl);
    setCopiedWebhook(true);
    setTimeout(() => setCopiedWebhook(false), 1800);
  }

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
        Loading InstaFlow...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={(u) => void handleAuthenticated(u)} />;
  }

  const filteredRules =
    ruleFilter === "all" ? rules : rules.filter((r) => r.triggerType === ruleFilter);

  const navItems: Array<{ id: TabId; label: string; icon: typeof LayoutDashboard }> = [
    { id: "setup", label: "Quick Setup", icon: Rocket },
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "rules", label: "Automations", icon: Zap },
    { id: "simulator", label: "Simulator", icon: Play },
    { id: "logs", label: "Activity Logs", icon: Activity },
    { id: "contacts", label: "Contacts", icon: Users },
    { id: "settings", label: "Settings", icon: SettingsIcon },
    ...(user.role === "admin"
      ? [{ id: "admin" as const, label: "Customers", icon: Building2 }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 lg:flex">
      {/* Sidebar */}
      <aside className="flex flex-col justify-between border-b border-slate-800/80 bg-slate-900/50 p-4 lg:w-64 lg:border-b-0 lg:border-r">
        <div>
          <div className="mb-6 flex items-center gap-3 px-2 pt-1">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-amber-500 via-fuchsia-500 to-violet-600 text-white shadow-lg shadow-fuchsia-950/50">
              <Instagram className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-white">InstaFlow</div>
              <div className="truncate text-[11px] text-slate-400">
                {user.businessName || user.name}
              </div>
            </div>
          </div>

          <nav className="flex gap-1 overflow-x-auto lg:flex-col">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                    active
                      ? "bg-gradient-to-r from-fuchsia-600/20 to-violet-600/15 text-white ring-1 ring-fuchsia-500/40"
                      : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? "text-fuchsia-400" : ""}`} />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="mt-6 hidden space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 lg:block">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Mode</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                settings?.automationMode === "live"
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-amber-500/15 text-amber-300"
              }`}
            >
              {settings?.automationMode === "live" ? "LIVE" : "TEST MODE"}
            </span>
          </div>

          <div className="text-[11px] text-slate-400">
            {settings?.igAccessTokenConfigured ? (
              <span className="text-emerald-400">
                Connected {settings.igUsername ? `@${settings.igUsername}` : "Instagram"}
              </span>
            ) : (
              <span>Not connected yet — open Quick Setup.</span>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 pt-2.5">
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-white">{user.name}</div>
              <div className="text-[10px] uppercase tracking-wider text-fuchsia-300">
                {user.plan} plan
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-6xl space-y-6">
          {/* Top Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-white sm:text-2xl">
                {navItems.find((n) => n.id === tab)?.label}
              </h1>
              <p className="text-xs text-slate-400 sm:text-sm">
                Welcome, {user.name}. Manage your Instagram DM &amp; Comment automations.
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void loadAll(user)}
                className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 transition hover:border-slate-700 hover:text-white"
                title="Refresh data"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingRule(null);
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-fuchsia-950/40 transition hover:brightness-110 sm:text-sm"
              >
                <Plus className="h-4 w-4" />
                New Rule
              </button>

              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 lg:hidden"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
            </div>
          </div>

          {bannerError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {bannerError}
            </div>
          )}

          {/* QUICK SETUP WIZARD TAB */}
          {tab === "setup" && settings && (
            <QuickSetupWizard
              user={user}
              settings={settings}
              onUpdated={() => loadAll(user)}
              onFinishToOverview={() => setTab("overview")}
            />
          )}

          {/* OVERVIEW TAB */}
          {tab === "overview" && (
            <div className="space-y-6">
              {!settings?.igAccessTokenConfigured && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-fuchsia-500/30 bg-gradient-to-r from-fuchsia-950/40 to-slate-900 p-4">
                  <div className="flex items-center gap-3">
                    <Rocket className="h-5 w-5 text-fuchsia-400" />
                    <div>
                      <div className="text-sm font-semibold text-white">
                        Ready to connect your Instagram?
                      </div>
                      <div className="text-xs text-slate-400">
                        Use the 3-step Quick Setup wizard—it takes under 2 minutes.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("setup")}
                    className="rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500"
                  >
                    Open Quick Setup
                  </button>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                  label="Automated DMs Sent"
                  value={stats?.totalDmsSent ?? 0}
                  hint={`${stats?.matchRate ?? 0}% webhook match rate`}
                  icon={Send}
                  accent="from-fuchsia-500 to-violet-600"
                />
                <StatCard
                  label="Comments Replied"
                  value={stats?.totalCommentsReplied ?? 0}
                  hint="Public comment replies"
                  icon={MessageCircle}
                  accent="from-amber-500 to-rose-500"
                />
                <StatCard
                  label="Active Rules"
                  value={`${stats?.activeRules ?? 0} / ${stats?.totalRules ?? 0}`}
                  hint="Comment, DM & Story rules"
                  icon={Bot}
                  accent="from-emerald-500 to-teal-500"
                />
                <StatCard
                  label="Captured Contacts"
                  value={stats?.totalContacts ?? 0}
                  hint={`${stats?.totalEvents ?? 0} total webhook events`}
                  icon={Users}
                  accent="from-sky-500 to-indigo-500"
                />
              </div>

              <div className="grid gap-6 lg:grid-cols-3">
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 lg:col-span-2">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        7-Day Automation Activity
                      </h2>
                      <p className="text-xs text-slate-400">
                        DMs dispatched and public comment replies over the last week
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-400">
                      <span className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-fuchsia-500" /> DMs
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Comments
                      </span>
                    </div>
                  </div>

                  {!stats?.dailySeries.length ? (
                    <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 text-center">
                      <Sparkles className="mb-2 h-6 w-6 text-fuchsia-400" />
                      <p className="text-sm font-medium text-slate-300">
                        No webhook events logged yet
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Try the Simulator to test your starter rules right now.
                      </p>
                      <button
                        type="button"
                        onClick={() => setTab("simulator")}
                        className="mt-3 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
                      >
                        Open Simulator
                      </button>
                    </div>
                  ) : (
                    <div className="flex h-48 items-end gap-3 pt-4">
                      {stats.dailySeries.map((day) => {
                        const maxVal = Math.max(
                          1,
                          ...stats.dailySeries.map((d) => d.dms + d.comments + d.skipped)
                        );
                        const dmH = Math.round((day.dms / maxVal) * 140);
                        const cmtH = Math.round((day.comments / maxVal) * 140);
                        return (
                          <div key={day.date} className="flex flex-1 flex-col items-center gap-2">
                            <div className="flex w-full max-w-[44px] items-end justify-center gap-1">
                              <div
                                style={{ height: `${Math.max(4, dmH)}px` }}
                                title={`${day.dms} DMs`}
                                className="w-4 rounded-t-md bg-fuchsia-500 transition-all"
                              />
                              <div
                                style={{ height: `${Math.max(4, cmtH)}px` }}
                                title={`${day.comments} Comments`}
                                className="w-4 rounded-t-md bg-amber-400 transition-all"
                              />
                            </div>
                            <span className="font-mono text-[10px] text-slate-400">
                              {day.date.slice(5)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-white">Recent Triggers</h2>
                    <button
                      type="button"
                      onClick={() => setTab("logs")}
                      className="text-xs text-fuchsia-400 hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {logs.slice(0, 5).map((log) => (
                      <div
                        key={log.id}
                        className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white">
                            @{log.username || "user"}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize ${
                              STATUS_BADGE[log.status] ?? STATUS_BADGE.skipped
                            }`}
                          >
                            {log.status}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-slate-400">
                          &ldquo;{log.incomingText}&rdquo;
                        </p>
                        <div className="mt-1 text-[10px] text-slate-500">
                          {log.ruleName ?? "No rule matched"}
                        </div>
                      </div>
                    ))}
                    {logs.length === 0 && (
                      <p className="py-8 text-center text-xs text-slate-500">
                        No recent events yet.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* RULES TAB */}
          {tab === "rules" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-1.5 rounded-xl border border-slate-800 bg-slate-900 p-1">
                  {(["all", "comment", "dm", "story_reply"] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setRuleFilter(kind)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                        ruleFilter === kind
                          ? "bg-slate-800 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {kind === "all" ? "All Rules" : TRIGGER_LABEL[kind]}
                    </button>
                  ))}
                </div>
                <div className="text-xs text-slate-400">
                  {filteredRules.length} rule{filteredRules.length === 1 ? "" : "s"}
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {filteredRules.map((rule) => (
                  <div
                    key={rule.id}
                    className={`flex flex-col justify-between rounded-2xl border p-5 transition ${
                      rule.isActive
                        ? "border-slate-800 bg-slate-900/75"
                        : "border-slate-800/50 bg-slate-900/35 opacity-75"
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                rule.triggerType === "comment"
                                  ? "bg-amber-500/15 text-amber-300"
                                  : rule.triggerType === "dm"
                                  ? "bg-fuchsia-500/15 text-fuchsia-300"
                                  : "bg-sky-500/15 text-sky-300"
                              }`}
                            >
                              {TRIGGER_LABEL[rule.triggerType]}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {rule.targetMediaLabel}
                            </span>
                          </div>
                          <h3 className="mt-1.5 text-base font-semibold text-white">
                            {rule.name}
                          </h3>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleToggleRule(rule)}
                          className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                            rule.isActive
                              ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40"
                              : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {rule.isActive ? "Active" : "Paused"}
                        </button>
                      </div>

                      {rule.description && (
                        <p className="text-xs text-slate-400">{rule.description}</p>
                      )}

                      <div className="flex flex-wrap gap-1.5">
                        {rule.matchMode === "any" ? (
                          <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-300">
                            Matches ANY message
                          </span>
                        ) : (
                          rule.keywords.map((kw) => (
                            <span
                              key={kw}
                              className="rounded-md border border-fuchsia-500/30 bg-fuchsia-500/10 px-2 py-0.5 font-mono text-[11px] text-fuchsia-200"
                            >
                              {rule.matchMode}: &ldquo;{kw}&rdquo;
                            </span>
                          ))
                        )}
                      </div>

                      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
                        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          DM Response
                        </div>
                        <p className="line-clamp-2">{rule.dmMessage}</p>
                        {rule.dmCtaTitle && (
                          <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-fuchsia-300">
                            <ExternalLink className="h-3 w-3" /> {rule.dmCtaTitle}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs text-slate-400">
                      <span>
                        {rule.triggerCount} triggers · {rule.cooldownMinutes}m cooldown
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRule(rule);
                            setModalOpen(true);
                          }}
                          className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                          title="Edit rule"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicateRule(rule.id)}
                          className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                          title="Duplicate rule"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteRule(rule.id)}
                          className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/10"
                          title="Delete rule"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SIMULATOR TAB */}
          {tab === "simulator" && (
            <SimulatorPanel rules={rules} onSimulated={() => void loadAll(user)} />
          )}

          {/* LOGS TAB */}
          {tab === "logs" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
                    <input
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      placeholder="Search username, text, rule..."
                      className="rounded-xl border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-white outline-none focus:border-fuchsia-500"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-400">
                    <Filter className="h-3.5 w-3.5" />
                    <select
                      value={logStatus}
                      onChange={(e) => setLogStatus(e.target.value)}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="all">All Statuses</option>
                      <option value="sent">Sent</option>
                      <option value="simulated">Simulated</option>
                      <option value="cooldown">Cooldown</option>
                      <option value="skipped">Skipped</option>
                      <option value="failed">Failed</option>
                    </select>
                    <select
                      value={logType}
                      onChange={(e) => setLogType(e.target.value)}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="all">All Triggers</option>
                      <option value="comment">Comments</option>
                      <option value="dm">DMs</option>
                      <option value="story_reply">Story Replies</option>
                    </select>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.clearLogs();
                    await loadAll(user);
                  }}
                  className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-rose-300"
                >
                  Clear Logs
                </button>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                      <tr>
                        <th className="px-4 py-3 font-medium">User &amp; Trigger</th>
                        <th className="px-4 py-3 font-medium">Incoming Text</th>
                        <th className="px-4 py-3 font-medium">Matched Rule</th>
                        <th className="px-4 py-3 font-medium">Automated Output</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {logs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-800/30">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-white">
                              @{log.username || "unknown"}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {TRIGGER_LABEL[log.eventType]}
                              {log.isSimulated ? " · Sim" : ""}
                            </div>
                          </td>
                          <td className="max-w-xs px-4 py-3 text-slate-200">
                            {log.incomingText}
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-slate-200">{log.ruleName ?? "—"}</div>
                            {log.matchedKeyword && (
                              <span className="font-mono text-[10px] text-fuchsia-300">
                                kw: {log.matchedKeyword}
                              </span>
                            )}
                          </td>
                          <td className="max-w-xs px-4 py-3 text-slate-300">
                            {log.dmSentText && (
                              <div className="line-clamp-2">{log.dmSentText}</div>
                            )}
                            {log.publicReplyText && (
                              <div className="mt-1 text-[11px] text-amber-300">
                                Reply: {log.publicReplyText}
                              </div>
                            )}
                            {log.errorMessage && (
                              <div className="text-[11px] text-rose-300">
                                {log.errorMessage}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${
                                STATUS_BADGE[log.status] ?? STATUS_BADGE.skipped
                              }`}
                            >
                              {log.status}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-400">
                            {new Date(log.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                      {logs.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                            No logs match your current filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* CONTACTS TAB */}
          {tab === "contacts" && (
            <div className="space-y-4">
              <div className="relative max-w-sm">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  value={contactSearch}
                  onChange={(e) => setContactSearch(e.target.value)}
                  placeholder="Search contacts by username or message..."
                  className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-fuchsia-500"
                />
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Instagram User</th>
                      <th className="px-4 py-3 font-medium">Last Interaction</th>
                      <th className="px-4 py-3 font-medium">Count</th>
                      <th className="px-4 py-3 font-medium">Rule Tags</th>
                      <th className="px-4 py-3 font-medium">Last Seen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {contacts.map((c) => (
                      <tr key={c.igUserId} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-white">
                            @{c.username || c.igUserId}
                          </div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {c.igUserId}
                          </div>
                        </td>
                        <td className="max-w-xs px-4 py-3 text-slate-300">
                          <span className="mr-1.5 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                            {c.lastInteractionType
                              ? TRIGGER_LABEL[c.lastInteractionType]
                              : "Event"}
                          </span>
                          {c.lastMessageText}
                        </td>
                        <td className="px-4 py-3 font-semibold text-white">
                          {c.interactionCount}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {c.tags.map((t) => (
                              <span
                                key={t}
                                className="rounded bg-fuchsia-500/15 px-2 py-0.5 text-[10px] text-fuchsia-300"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-400">
                          {new Date(c.lastSeenAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                    {contacts.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                          Contacts appear automatically when users comment or DM.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SIMPLIFIED SETTINGS TAB */}
          {tab === "settings" && (
            <div className="space-y-6">
              <form
                onSubmit={handleSaveSettings}
                className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      Workspace &amp; Instagram Settings
                    </h2>
                    <p className="text-xs text-slate-400">
                      Manage live/test mode or update your Instagram token anytime.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("setup")}
                    className="rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/10 px-3 py-1.5 text-xs font-medium text-fuchsia-200 hover:bg-fuchsia-500/20"
                  >
                    Launch Easy Setup Wizard
                  </button>
                </div>

                {settingsNotice && (
                  <div className="rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/10 px-4 py-2.5 text-xs text-fuchsia-200">
                    {settingsNotice}
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Automation Mode
                    </label>
                    <select
                      value={settingsForm.automationMode}
                      onChange={(e) =>
                        setSettingsForm((p) => ({
                          ...p,
                          automationMode: e.target.value as "live" | "dry_run",
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    >
                      <option value="dry_run">Safe Test Mode (Dry Run)</option>
                      <option value="live">Live (Reply to real followers)</option>
                    </select>
                  </div>

                  <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                    <div className="text-xs font-medium text-slate-300">
                      Instagram Account
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-slate-400">
                        {settings?.igAccessTokenConfigured
                          ? `Connected @${settings.igUsername || "instagram"}`
                          : "Not connected yet"}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const { url } = await api.startInstagramOAuth();
                              window.location.href = url;
                            } catch (err) {
                              setSettingsNotice(
                                err instanceof Error
                                  ? err.message
                                  : "Could not start Login with Instagram"
                              );
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-500 via-fuchsia-600 to-violet-600 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          <Instagram className="h-3.5 w-3.5" />
                          {settings?.igAccessTokenConfigured
                            ? "Switch Account"
                            : "Login with Instagram"}
                        </button>
                        {settings?.igAccessTokenConfigured && (
                          <button
                            type="button"
                            onClick={async () => {
                              await api.disconnectInstagram();
                              await loadAll(user);
                              setSettingsNotice("Instagram account disconnected.");
                            }}
                            className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:text-rose-300"
                          >
                            Disconnect
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-800 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedSettings((v) => !v)}
                    className="flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
                  >
                    {showAdvancedSettings ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                    Advanced / Custom Meta Developer Webhook Settings
                  </button>

                  {showAdvancedSettings && (
                    <div className="mt-4 space-y-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                      <div>
                        <div className="mb-1 text-xs font-medium text-slate-300">
                          Your Private Customer Webhook URL
                        </div>
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-xs text-fuchsia-300">
                          <span className="truncate">{customerWebhookUrl}</span>
                          <button
                            type="button"
                            onClick={copyWebhookUrl}
                            className="inline-flex shrink-0 items-center gap-1 text-slate-400 hover:text-white"
                          >
                            {copiedWebhook ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {copiedWebhook ? "Copied" : "Copy"}
                          </button>
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-300">
                            IG Account ID
                          </label>
                          <input
                            value={settingsForm.igAccountId}
                            onChange={(e) =>
                              setSettingsForm((p) => ({
                                ...p,
                                igAccountId: e.target.value,
                              }))
                            }
                            placeholder="Auto-detected"
                            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-300">
                            Manual Access Token (optional fallback)
                          </label>
                          <input
                            type="password"
                            value={settingsForm.igAccessToken}
                            onChange={(e) =>
                              setSettingsForm((p) => ({
                                ...p,
                                igAccessToken: e.target.value,
                              }))
                            }
                            placeholder="Only if not using Login with Instagram"
                            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-300">
                            Verify Token ({settings?.metaVerifyTokenPreview})
                          </label>
                          <input
                            value={settingsForm.metaVerifyToken}
                            onChange={(e) =>
                              setSettingsForm((p) => ({
                                ...p,
                                metaVerifyToken: e.target.value,
                              }))
                            }
                            placeholder="Keep existing"
                            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-300">
                            Meta App Secret
                          </label>
                          <input
                            type="password"
                            value={settingsForm.metaAppSecret}
                            onChange={(e) =>
                              setSettingsForm((p) => ({
                                ...p,
                                metaAppSecret: e.target.value,
                              }))
                            }
                            placeholder="Optional override"
                            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
                  >
                    {savingSettings ? "Saving..." : "Save Settings"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTestInstagram()}
                    disabled={testingIg}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60"
                  >
                    {testingIg ? "Testing..." : "Test IG Connection"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* SAAS OWNER ADMIN TAB */}
          {tab === "admin" && user.role === "admin" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-amber-500/30 bg-slate-900/70 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      1-Click &ldquo;Login with Instagram&rdquo; Platform Setup (Owner Only)
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Save your Meta Instagram App credentials once here so every customer
                      simply clicks <strong>Login with Instagram</strong>—no tokens needed.
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      settings?.oauthAvailable
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {settings?.oauthAvailable ? "OAuth Active" : "Setup Required"}
                  </span>
                </div>

                {platformNotice && (
                  <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                    {platformNotice}
                  </div>
                )}

                {platformOAuth && (
                  <div className="mt-4 grid gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-[11px] sm:grid-cols-2">
                    <div>
                      <span className="text-slate-400">OAuth Redirect URI (Meta App):</span>
                      <code className="mt-1 block truncate text-fuchsia-300">
                        {platformOAuth.oauthRedirectUri}
                      </code>
                    </div>
                    <div>
                      <span className="text-slate-400">Shared Webhook URL (Meta App):</span>
                      <code className="mt-1 block truncate text-amber-300">
                        {platformOAuth.sharedWebhookUrl}
                      </code>
                    </div>
                  </div>
                )}

                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Meta Developer App ID (numeric)
                    </label>
                    <input
                      value={platformForm.metaAppId}
                      onChange={(e) =>
                        setPlatformForm((p) => ({ ...p, metaAppId: e.target.value }))
                      }
                      placeholder="123456789012345"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Meta Developer App Secret{" "}
                      <span className="text-slate-500">
                        ({platformOAuth?.metaAppSecretConfigured ? "Saved" : "Not set"})
                      </span>
                    </label>
                    <input
                      type="password"
                      value={platformForm.metaAppSecret}
                      onChange={(e) =>
                        setPlatformForm((p) => ({ ...p, metaAppSecret: e.target.value }))
                      }
                      placeholder="32-char secret from Meta Portal"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Unified Login Config ID
                    </label>
                    <input
                      value={platformForm.metaLoginConfigId}
                      onChange={(e) =>
                        setPlatformForm((p) => ({
                          ...p,
                          metaLoginConfigId: e.target.value,
                        }))
                      }
                      placeholder="1911250390043038"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Shared Webhook Verify Token
                    </label>
                    <input
                      value={platformForm.metaVerifyToken}
                      onChange={(e) =>
                        setPlatformForm((p) => ({ ...p, metaVerifyToken: e.target.value }))
                      }
                      placeholder="instaflow_verify_token"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={savingPlatform}
                  onClick={async () => {
                    setSavingPlatform(true);
                    setPlatformNotice(null);
                    try {
                      const updated = await api.updatePlatformOAuth(platformForm);
                      setPlatformOAuth(updated);
                      setPlatformForm((p) => ({ ...p, metaAppSecret: "" }));
                      setPlatformNotice("Platform Instagram Login settings saved!");
                      await loadAll(user);
                    } catch (err) {
                      setPlatformNotice(
                        err instanceof Error ? err.message : "Failed to save"
                      );
                    } finally {
                      setSavingPlatform(false);
                    }
                  }}
                  className="mt-4 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:brightness-110 disabled:opacity-60"
                >
                  {savingPlatform ? "Saving..." : "Save Platform Instagram App"}
                </button>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <h2 className="text-base font-semibold text-white">
                  Customer Accounts ({customers.length})
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Manage every customer signed up on your InstaFlow SaaS platform.
                </p>

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 text-slate-400">
                      <tr>
                        <th className="py-2.5 pr-4 font-medium">Customer</th>
                        <th className="py-2.5 pr-4 font-medium">Instagram</th>
                        <th className="py-2.5 pr-4 font-medium">Rules / Events</th>
                        <th className="py-2.5 pr-4 font-medium">Plan</th>
                        <th className="py-2.5 font-medium">Joined</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {customers.map((c) => (
                        <tr key={c.id}>
                          <td className="py-3 pr-4">
                            <div className="font-semibold text-white">
                              {c.name}{" "}
                              {c.role === "admin" && (
                                <span className="ml-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                                  Owner
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">{c.email}</div>
                          </td>
                          <td className="py-3 pr-4">
                            {c.igConnected ? (
                              <span className="text-emerald-300">
                                {c.igUsername ? `@${c.igUsername}` : "Connected"} (
                                {c.automationMode})
                              </span>
                            ) : (
                              <span className="text-slate-500">Not connected</span>
                            )}
                          </td>
                          <td className="py-3 pr-4 text-slate-300">
                            {c.ruleCount} rules · {c.eventCount} events
                          </td>
                          <td className="py-3 pr-4">
                            <select
                              value={c.plan}
                              onChange={async (e) => {
                                await api.updateCustomer(c.id, {
                                  plan: e.target.value as UserPlan,
                                });
                                await loadAll(user);
                              }}
                              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                            >
                              <option value="starter">Starter</option>
                              <option value="pro">Pro</option>
                              <option value="agency">Agency</option>
                            </select>
                          </td>
                          <td className="py-3 font-mono text-[11px] text-slate-400">
                            {new Date(c.createdAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {modalOpen && (
        <RuleModal
          initialRule={editingRule}
          onClose={() => setModalOpen(false)}
          onSave={handleSaveRule}
        />
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent,
}: {
  label: string;
  value: string | number;
  hint: string;
  icon: typeof Send;
  accent: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-400">{label}</span>
        <div
          className={`flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-tr ${accent} text-white`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="mt-3 text-2xl font-bold tracking-tight text-white">{value}</div>
      <div className="mt-1 text-xs text-slate-500">{hint}</div>
    </div>
  );
}
