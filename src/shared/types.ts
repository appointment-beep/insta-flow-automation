export type TriggerType = "comment" | "dm" | "story_reply";
export type MatchMode = "contains" | "exact" | "regex" | "any";
export type LogStatus = "sent" | "simulated" | "skipped" | "cooldown" | "failed";
export type UserRole = "admin" | "customer";
export type UserPlan = "starter" | "pro" | "agency";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  businessName: string;
  role: UserRole;
  plan: UserPlan;
  webhookKey: string;
  createdAt: string;
}

export interface AdminCustomerSummary extends AuthUser {
  igUsername: string;
  igConnected: boolean;
  automationMode: "live" | "dry_run";
  ruleCount: number;
  eventCount: number;
}

export interface AutomationRule {
  id: string;
  userId: string;
  name: string;
  description: string;
  triggerType: TriggerType;
  targetMediaId: string | null;
  targetMediaLabel: string;
  matchMode: MatchMode;
  keywords: string[];
  excludeKeywords: string[];
  publicReplyEnabled: boolean;
  publicReplies: string[];
  dmMessage: string;
  dmCtaTitle: string | null;
  dmCtaUrl: string | null;
  cooldownMinutes: number;
  isActive: boolean;
  triggerCount: number;
  lastTriggeredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateRuleInput {
  name: string;
  description?: string;
  triggerType: TriggerType;
  targetMediaId?: string | null;
  targetMediaLabel?: string;
  matchMode: MatchMode;
  keywords: string[];
  excludeKeywords?: string[];
  publicReplyEnabled?: boolean;
  publicReplies?: string[];
  dmMessage: string;
  dmCtaTitle?: string | null;
  dmCtaUrl?: string | null;
  cooldownMinutes?: number;
  isActive?: boolean;
}

export interface AutomationLog {
  id: string;
  userId: string;
  ruleId: string | null;
  ruleName: string | null;
  eventType: TriggerType;
  isSimulated: boolean;
  igUserId: string | null;
  username: string | null;
  mediaId: string | null;
  commentId: string | null;
  incomingText: string;
  matchedKeyword: string | null;
  publicReplyText: string | null;
  dmSentText: string | null;
  status: LogStatus;
  errorMessage: string | null;
  createdAt: string;
}

export interface Contact {
  igUserId: string;
  username: string | null;
  fullName: string | null;
  lastInteractionType: TriggerType | null;
  lastMessageText: string | null;
  interactionCount: number;
  tags: string[];
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface OverviewStats {
  totalDmsSent: number;
  totalCommentsReplied: number;
  activeRules: number;
  totalRules: number;
  totalContacts: number;
  totalEvents: number;
  matchRate: number;
  dailySeries: Array<{
    date: string;
    dms: number;
    comments: number;
    skipped: number;
  }>;
}

export interface PublicSettings {
  automationMode: "live" | "dry_run";
  igAccountId: string;
  igUsername: string;
  metaVerifyTokenConfigured: boolean;
  metaVerifyTokenPreview: string;
  metaAppSecretConfigured: boolean;
  igAccessTokenConfigured: boolean;
  oauthAvailable: boolean;
  onboardingCompleted: boolean;
  webhookKey: string;
  webhookPath: string;
  sharedWebhookPath: string;
}

export interface PlatformOAuthSettings {
  metaAppId: string;
  metaAppSecretConfigured: boolean;
  metaLoginConfigId: string;
  metaVerifyToken: string;
  oauthRedirectUri: string;
  sharedWebhookUrl: string;
}

export interface InstagramMediaItem {
  id: string;
  caption?: string;
  media_type?: string;
  media_product_type?: string;
  thumbnail_url?: string;
  media_url?: string;
  permalink?: string;
  timestamp?: string;
}
