import type { AutomationRule, TriggerType } from "../../shared/types";

export interface IncomingEvent {
  eventType: TriggerType;
  igUserId: string;
  username: string;
  text: string;
  mediaId: string | null;
  commentId: string | null;
  rawPayload?: unknown;
}

export interface MatchResult {
  rule: AutomationRule;
  matchedKeyword: string;
}

/**
 * Evaluates active automation rules in priority order (specific media IDs before wildcards)
 * and returns the first matching rule and matched keyword.
 */
export function findMatchingRule(
  rules: AutomationRule[],
  event: IncomingEvent
): MatchResult | null {
  const candidates = rules
    .filter((r) => r.isActive && r.triggerType === event.eventType)
    .sort((a, b) => {
      const aSpecific = a.targetMediaId && a.targetMediaId !== "*" ? 0 : 1;
      const bSpecific = b.targetMediaId && b.targetMediaId !== "*" ? 0 : 1;
      return aSpecific - bSpecific;
    });

  const normalizedText = event.text.trim().toLowerCase();

  for (const rule of candidates) {
    if (
      event.eventType === "comment" &&
      rule.targetMediaId &&
      rule.targetMediaId !== "*" &&
      rule.targetMediaId !== event.mediaId
    ) {
      continue;
    }

    const excluded = rule.excludeKeywords.some((kw) => {
      const cleaned = kw.trim().toLowerCase();
      return cleaned.length > 0 && normalizedText.includes(cleaned);
    });
    if (excluded) continue;

    if (rule.matchMode === "any") {
      return { rule, matchedKeyword: "*" };
    }

    for (const rawKw of rule.keywords) {
      const kw = rawKw.trim();
      if (!kw) continue;
      const kwLower = kw.toLowerCase();

      if (rule.matchMode === "exact" && normalizedText === kwLower) {
        return { rule, matchedKeyword: kw };
      }

      if (rule.matchMode === "contains" && normalizedText.includes(kwLower)) {
        return { rule, matchedKeyword: kw };
      }

      if (rule.matchMode === "regex") {
        try {
          const regex = new RegExp(kw, "i");
          const match = event.text.match(regex);
          if (match) {
            return { rule, matchedKeyword: match[0] || kw };
          }
        } catch {
          // Ignore malformed regex so one bad rule never breaks other rules
        }
      }
    }
  }

  return null;
}

/**
 * Substitutes {{username}}, {{keyword}}, and {{text}} placeholders into message templates.
 */
export function renderTemplate(
  template: string,
  vars: { username: string; keyword: string; text: string }
): string {
  return template
    .replace(/\{\{\s*username\s*\}\}/gi, vars.username || "there")
    .replace(/\{\{\s*keyword\s*\}\}/gi, vars.keyword || "")
    .replace(/\{\{\s*text\s*\}\}/gi, vars.text || "");
}

/**
 * Picks a random reply variant from the configured array of public comment replies.
 */
export function pickPublicReply(replies: string[]): string | null {
  const valid = replies.map((r) => r.trim()).filter(Boolean);
  if (valid.length === 0) return null;
  const idx = Math.floor(Math.random() * valid.length);
  return valid[idx] ?? valid[0];
}
