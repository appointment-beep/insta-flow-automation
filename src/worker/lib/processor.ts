import type { AutomationLog } from "../../shared/types";
import {
  insertLog,
  isWithinCooldown,
  listRules,
  recordRuleTriggered,
  touchCooldown,
  upsertContact,
  type RuntimeConfig,
} from "./db";
import { sendInstagramDm, sendPublicCommentReply } from "./instagram";
import { findMatchingRule, pickPublicReply, renderTemplate, type IncomingEvent } from "./matcher";

interface MetaWebhookBody {
  object?: string;
  entry?: Array<{
    id?: string;
    time?: number;
    changes?: Array<{
      field?: string;
      value?: {
        id?: string;
        text?: string;
        from?: { id?: string; username?: string };
        media?: { id?: string };
      };
    }>;
    messaging?: Array<{
      sender?: { id?: string };
      recipient?: { id?: string };
      message?: {
        mid?: string;
        text?: string;
        is_echo?: boolean;
        reply_to?: { story?: { id?: string; url?: string } };
      };
    }>;
  }>;
}

/**
 * Extracts normalized comment, DM, and story_reply events from a Meta Instagram webhook payload.
 */
export function parseMetaWebhookEvents(
  body: MetaWebhookBody,
  ownAccountId: string
): IncomingEvent[] {
  const events: IncomingEvent[] = [];
  if (!body || body.object !== "instagram" || !Array.isArray(body.entry)) {
    return events;
  }

  for (const entry of body.entry) {
    // 1. Comment events (entry.changes with field === 'comments')
    if (Array.isArray(entry.changes)) {
      for (const change of entry.changes) {
        if (change.field === "comments" && change.value?.text) {
          const fromId = change.value.from?.id ?? "";
          if (ownAccountId && fromId === ownAccountId) {
            // Skip comments authored by our own account to avoid reply loops
            continue;
          }
          events.push({
            eventType: "comment",
            igUserId: fromId || "unknown_user",
            username: change.value.from?.username ?? "instagram_user",
            text: change.value.text,
            mediaId: change.value.media?.id ?? null,
            commentId: change.value.id ?? null,
            rawPayload: change,
          });
        }
      }
    }

    // 2. DM & Story Reply events (entry.messaging)
    if (Array.isArray(entry.messaging)) {
      for (const msg of entry.messaging) {
        if (msg.message?.is_echo) continue;
        const senderId = msg.sender?.id ?? "";
        if (!senderId || (ownAccountId && senderId === ownAccountId)) continue;
        const text = msg.message?.text?.trim();
        if (!text) continue;

        const isStoryReply = Boolean(msg.message?.reply_to?.story);
        events.push({
          eventType: isStoryReply ? "story_reply" : "dm",
          igUserId: senderId,
          username: `user_${senderId.slice(-5)}`,
          text,
          mediaId: msg.message?.reply_to?.story?.id ?? null,
          commentId: null,
          rawPayload: msg,
        });
      }
    }
  }

  return events;
}

/**
 * Executes rule matching, cooldown verification, Meta Graph API delivery (or dry-run simulation),
 * contact CRM upsert, and D1 audit logging for a single incoming event.
 */
export async function processIncomingEvent(params: {
  db: D1Database;
  config: RuntimeConfig;
  event: IncomingEvent;
  forceSimulate?: boolean;
}): Promise<AutomationLog> {
  const { db, config, event } = params;
  const isSimulated = Boolean(params.forceSimulate) || config.automationMode === "dry_run";

  const rules = await listRules(db);
  const match = findMatchingRule(rules, event);

  await upsertContact(db, {
    igUserId: event.igUserId,
    username: event.username,
    interactionType: event.eventType,
    messageText: event.text,
    tag: match ? `rule:${match.rule.name}` : null,
  });

  if (!match) {
    return insertLog(db, {
      ruleId: null,
      ruleName: null,
      eventType: event.eventType,
      isSimulated,
      igUserId: event.igUserId,
      username: event.username,
      mediaId: event.mediaId,
      commentId: event.commentId,
      incomingText: event.text,
      matchedKeyword: null,
      publicReplyText: null,
      dmSentText: null,
      status: "skipped",
      errorMessage: "No active automation rule matched this trigger and keyword.",
      rawPayload: event.rawPayload,
    });
  }

  const { rule, matchedKeyword } = match;
  const inCooldown = await isWithinCooldown(db, rule.id, event.igUserId, rule.cooldownMinutes);
  if (inCooldown) {
    return insertLog(db, {
      ruleId: rule.id,
      ruleName: rule.name,
      eventType: event.eventType,
      isSimulated,
      igUserId: event.igUserId,
      username: event.username,
      mediaId: event.mediaId,
      commentId: event.commentId,
      incomingText: event.text,
      matchedKeyword,
      publicReplyText: null,
      dmSentText: null,
      status: "cooldown",
      errorMessage: `Cooldown active (${rule.cooldownMinutes}m window) for this user.`,
      rawPayload: event.rawPayload,
    });
  }

  const templateVars = {
    username: event.username,
    keyword: matchedKeyword,
    text: event.text,
  };

  const dmText = renderTemplate(rule.dmMessage, templateVars);
  const publicReplyRaw =
    event.eventType === "comment" && rule.publicReplyEnabled
      ? pickPublicReply(rule.publicReplies)
      : null;
  const publicReplyText = publicReplyRaw ? renderTemplate(publicReplyRaw, templateVars) : null;

  if (isSimulated) {
    await Promise.all([
      recordRuleTriggered(db, rule.id),
      touchCooldown(db, rule.id, event.igUserId),
    ]);
    return insertLog(db, {
      ruleId: rule.id,
      ruleName: rule.name,
      eventType: event.eventType,
      isSimulated: true,
      igUserId: event.igUserId,
      username: event.username,
      mediaId: event.mediaId,
      commentId: event.commentId,
      incomingText: event.text,
      matchedKeyword,
      publicReplyText,
      dmSentText: dmText,
      status: "simulated",
      errorMessage: null,
      rawPayload: event.rawPayload,
    });
  }

  if (!config.igAccessToken) {
    return insertLog(db, {
      ruleId: rule.id,
      ruleName: rule.name,
      eventType: event.eventType,
      isSimulated: false,
      igUserId: event.igUserId,
      username: event.username,
      mediaId: event.mediaId,
      commentId: event.commentId,
      incomingText: event.text,
      matchedKeyword,
      publicReplyText,
      dmSentText: dmText,
      status: "failed",
      errorMessage: "Live mode requires IG_ACCESS_TOKEN configured in Settings or Worker secrets.",
      rawPayload: event.rawPayload,
    });
  }

  const metaConfig = {
    accessToken: config.igAccessToken,
    apiVersion: config.metaGraphApiVersion,
    igAccountId: config.igAccountId,
  };

  try {
    if (publicReplyText && event.commentId) {
      await sendPublicCommentReply({
        config: metaConfig,
        commentId: event.commentId,
        message: publicReplyText,
      });
    }

    const recipient =
      event.eventType === "comment" && event.commentId
        ? { comment_id: event.commentId }
        : { id: event.igUserId };

    await sendInstagramDm({
      config: metaConfig,
      recipient,
      text: dmText,
      ctaTitle: rule.dmCtaTitle,
      ctaUrl: rule.dmCtaUrl,
    });

    await Promise.all([
      recordRuleTriggered(db, rule.id),
      touchCooldown(db, rule.id, event.igUserId),
    ]);

    return insertLog(db, {
      ruleId: rule.id,
      ruleName: rule.name,
      eventType: event.eventType,
      isSimulated: false,
      igUserId: event.igUserId,
      username: event.username,
      mediaId: event.mediaId,
      commentId: event.commentId,
      incomingText: event.text,
      matchedKeyword,
      publicReplyText,
      dmSentText: dmText,
      status: "sent",
      errorMessage: null,
      rawPayload: event.rawPayload,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(
      JSON.stringify({
        message: "instagram automation delivery failed",
        ruleId: rule.id,
        eventType: event.eventType,
        error: message,
      })
    );
    return insertLog(db, {
      ruleId: rule.id,
      ruleName: rule.name,
      eventType: event.eventType,
      isSimulated: false,
      igUserId: event.igUserId,
      username: event.username,
      mediaId: event.mediaId,
      commentId: event.commentId,
      incomingText: event.text,
      matchedKeyword,
      publicReplyText,
      dmSentText: dmText,
      status: "failed",
      errorMessage: message,
      rawPayload: event.rawPayload,
    });
  }
}
