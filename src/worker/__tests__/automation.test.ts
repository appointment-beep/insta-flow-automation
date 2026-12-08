import { describe, expect, it } from "vitest";
import type { AutomationRule } from "../../shared/types";
import { findMatchingRule, renderTemplate } from "../lib/matcher";
import { parseMetaWebhookEvents } from "../lib/processor";
import {
  hashPassword,
  sha256Hex,
  timingSafeEqualStrings,
  verifyMetaSignature,
  verifyPassword,
} from "../lib/security";

const baseRule: AutomationRule = {
  id: "rule-1",
  userId: "usr_demo",
  name: "Guide DM",
  description: "",
  triggerType: "comment",
  targetMediaId: "*",
  targetMediaLabel: "Any Post",
  matchMode: "contains",
  keywords: ["guide", "link"],
  excludeKeywords: ["spam"],
  publicReplyEnabled: true,
  publicReplies: ["Sent to DM!"],
  dmMessage: "Hey {{username}}, here is your {{keyword}}!",
  dmCtaTitle: "Open",
  dmCtaUrl: "https://example.com",
  cooldownMinutes: 60,
  isActive: true,
  triggerCount: 0,
  lastTriggeredAt: null,
  createdAt: "2026-12-08T00:00:00Z",
  updatedAt: "2026-12-08T00:00:00Z",
};

describe("automation matcher", () => {
  it("matches comment keyword case-insensitively and renders templates", () => {
    const match = findMatchingRule([baseRule], {
      eventType: "comment",
      igUserId: "u1",
      username: "alex",
      text: "Please send the GUIDE!",
      mediaId: "media-123",
      commentId: "cmt-1",
    });

    expect(match).not.toBeNull();
    expect(match?.matchedKeyword).toBe("guide");
    const msg = renderTemplate(match!.rule.dmMessage, {
      username: "alex",
      keyword: match!.matchedKeyword,
      text: "Please send the GUIDE!",
    });
    expect(msg).toBe("Hey alex, here is your guide!");
  });

  it("skips when excluded keyword is present", () => {
    const match = findMatchingRule([baseRule], {
      eventType: "comment",
      igUserId: "u1",
      username: "alex",
      text: "this guide is spam",
      mediaId: "media-123",
      commentId: "cmt-1",
    });

    expect(match).toBeNull();
  });

  it("prioritizes specific mediaId rules over wildcard rules", () => {
    const specificRule: AutomationRule = {
      ...baseRule,
      id: "rule-specific",
      name: "Specific Reel",
      targetMediaId: "reel-999",
    };

    const match = findMatchingRule([baseRule, specificRule], {
      eventType: "comment",
      igUserId: "u2",
      username: "sam",
      text: "guide please",
      mediaId: "reel-999",
      commentId: "cmt-2",
    });

    expect(match?.rule.id).toBe("rule-specific");
  });
});

describe("meta webhook parser & security", () => {
  it("extracts entryId, comments, and DMs while ignoring own echoes", () => {
    const events = parseMetaWebhookEvents(
      {
        object: "instagram",
        entry: [
          {
            id: "ig_biz_account_123",
            changes: [
              {
                field: "comments",
                value: {
                  id: "c_1",
                  text: "Send link",
                  from: { id: "user_9", username: "maya" },
                  media: { id: "m_1" },
                },
              },
              {
                field: "comments",
                value: {
                  id: "c_own",
                  text: "Sent to DM!",
                  from: { id: "own_ig_id", username: "brand" },
                  media: { id: "m_1" },
                },
              },
            ],
            messaging: [
              {
                sender: { id: "user_10" },
                recipient: { id: "ig_biz_account_123" },
                message: { text: "What is the pricing?", is_echo: false },
              },
              {
                sender: { id: "own_ig_id" },
                message: { text: "Auto reply", is_echo: true },
              },
            ],
          },
        ],
      },
      "own_ig_id"
    );

    expect(events).toHaveLength(2);
    expect(events[0].entryId).toBe("ig_biz_account_123");
    expect(events[0].eventType).toBe("comment");
    expect(events[0].username).toBe("maya");
    expect(events[1].entryId).toBe("ig_biz_account_123");
    expect(events[1].eventType).toBe("dm");
    expect(events[1].text).toBe("What is the pricing?");
  });

  it("verifies HMAC-SHA256 Meta signatures and PBKDF2 passwords", async () => {
    const body = '{"object":"instagram"}';
    const secret = "test_app_secret";
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
    const hex = Array.from(new Uint8Array(sig))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    expect(await verifyMetaSignature(body, `sha256=${hex}`, secret)).toBe(true);
    expect(await verifyMetaSignature(body, "sha256=deadbeef", secret)).toBe(false);
    expect(timingSafeEqualStrings("abc", "abc")).toBe(true);
    expect(timingSafeEqualStrings("abc", "abd")).toBe(false);

    const hash = await hashPassword("supersecret123");
    expect(await verifyPassword("supersecret123", hash)).toBe(true);
    expect(await verifyPassword("wrongpassword", hash)).toBe(false);

    const tokenDigest = await sha256Hex("session_abc");
    expect(tokenDigest).toHaveLength(64);
  });
});
