export type TriggerType = "comment" | "dm" | "story_reply";
export type MatchMode = "contains" | "exact" | "regex" | "any";
export type LogStatus = "sent" | "simulated" | "skipped" | "cooldown" | "failed";

export interface AutomationRule {
  id: string;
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
  dashboardAuthRequired: boolean;
  webhookPath: string;
}
