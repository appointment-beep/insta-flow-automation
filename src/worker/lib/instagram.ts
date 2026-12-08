export interface MetaApiConfig {
  accessToken: string;
  apiVersion: string;
  igAccountId: string;
}

export interface SendMessageOptions {
  config: MetaApiConfig;
  recipient: { id?: string; comment_id?: string };
  text: string;
  ctaTitle?: string | null;
  ctaUrl?: string | null;
}

interface MetaErrorBody {
  error?: {
    message?: string;
    type?: string;
    code?: number;
  };
}

/**
 * Chooses graph.instagram.com for Instagram Login tokens (IGAA/IGQ) or graph.facebook.com
 * for Facebook Graph Page-linked tokens (EAA...).
 */
function resolveGraphOrigin(accessToken: string): string {
  const trimmed = accessToken.trim();
  if (trimmed.startsWith("IG")) {
    return "https://graph.instagram.com";
  }
  return "https://graph.facebook.com";
}

async function parseMetaResponse<T>(res: Response): Promise<T> {
  const data = (await res.json()) as T & MetaErrorBody;
  if (!res.ok) {
    const msg = data?.error?.message || `Meta API error (${res.status})`;
    throw new Error(msg);
  }
  return data;
}

/**
 * Posts a public reply under an Instagram comment.
 */
export async function sendPublicCommentReply(params: {
  config: MetaApiConfig;
  commentId: string;
  message: string;
}): Promise<{ id: string }> {
  const origin = resolveGraphOrigin(params.config.accessToken);
  const url = `${origin}/${params.config.apiVersion}/${encodeURIComponent(
    params.commentId
  )}/replies`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.config.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ message: params.message }),
  });

  return parseMetaResponse<{ id: string }>(res);
}

/**
 * Sends a DM either in response to a comment (`comment_id`) or directly to an IGSID (`id`).
 * Supports an optional CTA URL button template.
 */
export async function sendInstagramDm(
  opts: SendMessageOptions
): Promise<{ message_id?: string; recipient_id?: string }> {
  const origin = resolveGraphOrigin(opts.config.accessToken);
  const targetAccount = opts.config.igAccountId || "me";
  const url = `${origin}/${opts.config.apiVersion}/${encodeURIComponent(
    targetAccount
  )}/messages`;

  const hasCta = Boolean(opts.ctaTitle?.trim() && opts.ctaUrl?.trim());
  const textWithLink = hasCta ? `${opts.text}\n\n${opts.ctaUrl!.trim()}` : opts.text;

  // Comment private replies (recipient.comment_id) only get 1 attempt and Meta frequently
  // rejects button templates on cold/non-follower comments, burning the slot. Send plain text+URL.
  if (opts.recipient.comment_id) {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opts.config.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        recipient: opts.recipient,
        message: { text: textWithLink },
      }),
    });
    return parseMetaResponse<{ message_id?: string; recipient_id?: string }>(res);
  }

  const messagePayload = hasCta
    ? {
        attachment: {
          type: "template",
          payload: {
            template_type: "button",
            text: opts.text,
            buttons: [
              {
                type: "web_url",
                url: opts.ctaUrl!.trim(),
                title: opts.ctaTitle!.trim().slice(0, 20),
              },
            ],
          },
        },
      }
    : { text: opts.text };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.config.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      recipient: opts.recipient,
      message: messagePayload,
    }),
  });

  if (!res.ok && hasCta) {
    // Fallback to plain text + URL if template fails on recipient
    const fallbackRes = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opts.config.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        recipient: opts.recipient,
        message: { text: textWithLink },
      }),
    });
    return parseMetaResponse<{ message_id?: string; recipient_id?: string }>(fallbackRes);
  }

  return parseMetaResponse<{ message_id?: string; recipient_id?: string }>(res);
}

/**
 * Tests the configured Instagram Access Token & auto-discovers Account ID + username.
 */
export async function verifyInstagramConnection(config: MetaApiConfig): Promise<{
  id: string;
  username?: string;
  name?: string;
}> {
  const origin = resolveGraphOrigin(config.accessToken);
  if (!config.igAccountId && origin.includes("facebook.com")) {
    const assignedRes = await fetch(
      `https://graph.facebook.com/${config.apiVersion}/me/assigned_instagram_accounts?fields=id,username`,
      { headers: { Authorization: `Bearer ${config.accessToken}` } }
    );
    if (assignedRes.ok) {
      const assigned = (await assignedRes.json()) as {
        data?: Array<{ id: string; username?: string }>;
      };
      if (assigned.data?.[0]?.id) {
        return {
          id: assigned.data[0].id,
          username: assigned.data[0].username,
        };
      }
    }
  }

  const node = config.igAccountId || "me";
  const fields = origin.includes("instagram.com")
    ? "user_id,username,name"
    : "id,username,name";

  const url = `${origin}/${config.apiVersion}/${encodeURIComponent(
    node
  )}?fields=${fields}`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
    },
  });

  const data = await parseMetaResponse<{
    id?: string;
    user_id?: string;
    username?: string;
    name?: string;
  }>(res);

  return {
    id: data.user_id || data.id || config.igAccountId,
    username: data.username,
    name: data.name,
  };
}

/**
 * Fetches recent Instagram Reels & Posts with thumbnails and product types
 * so customers can visually select a specific Reel or Post to automate.
 */
export async function fetchInstagramMedia(config: MetaApiConfig): Promise<
  Array<{
    id: string;
    caption?: string;
    media_type?: string;
    media_product_type?: string;
    thumbnail_url?: string;
    media_url?: string;
    permalink?: string;
    timestamp?: string;
  }>
> {
  const origin = resolveGraphOrigin(config.accessToken);
  const node = config.igAccountId || "me";
  const url = `${origin}/${config.apiVersion}/${encodeURIComponent(
    node
  )}/media?fields=id,caption,media_type,media_product_type,thumbnail_url,media_url,permalink,timestamp&limit=24`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
    },
  });

  const payload = await parseMetaResponse<{
    data?: Array<{
      id: string;
      caption?: string;
      media_type?: string;
      media_product_type?: string;
      thumbnail_url?: string;
      media_url?: string;
      permalink?: string;
      timestamp?: string;
    }>;
  }>(res);

  return payload.data ?? [];
}

/**
 * Subscribes a newly logged-in Instagram account to comments & messages webhooks automatically.
 */
export async function subscribeInstagramWebhooks(config: MetaApiConfig): Promise<boolean> {
  const origin = resolveGraphOrigin(config.accessToken);
  const node = config.igAccountId || "me";
  const url = `${origin}/${config.apiVersion}/${encodeURIComponent(
    node
  )}/subscribed_apps?subscribed_fields=comments,messages`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
    },
  });

  return res.ok;
}

/**
 * Exchanges a Meta Unified Login (Facebook Login for Business) authorization code
 * for a long-lived user access token and discovers the connected Instagram Business account.
 */
export async function exchangeUnifiedOAuthCode(params: {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  code: string;
  apiVersion: string;
}): Promise<{
  accessToken: string;
  igAccountId: string;
  igUsername?: string;
  pageId?: string;
}> {
  const tokenUrl = new URL(`https://graph.facebook.com/${params.apiVersion}/oauth/access_token`);
  tokenUrl.searchParams.set("client_id", params.clientId);
  tokenUrl.searchParams.set("redirect_uri", params.redirectUri);
  tokenUrl.searchParams.set("client_secret", params.clientSecret);
  tokenUrl.searchParams.set("code", params.code);

  const shortRes = await fetch(tokenUrl.toString());
  const shortData = await parseMetaResponse<{ access_token: string }>(shortRes);

  // Exchange for 60-day long-lived user token
  let userToken = shortData.access_token;
  const longUrl = new URL(`https://graph.facebook.com/${params.apiVersion}/oauth/access_token`);
  longUrl.searchParams.set("grant_type", "fb_exchange_token");
  longUrl.searchParams.set("client_id", params.clientId);
  longUrl.searchParams.set("client_secret", params.clientSecret);
  longUrl.searchParams.set("fb_exchange_token", shortData.access_token);

  const longRes = await fetch(longUrl.toString());
  if (longRes.ok) {
    const longData = (await longRes.json()) as { access_token?: string };
    if (longData.access_token) {
      userToken = longData.access_token;
    }
  }

  // 1. Unified Login (Business Integration System User) exposes authorized IG accounts here
  const assignedUrl = `https://graph.facebook.com/${params.apiVersion}/me/assigned_instagram_accounts?fields=id,username`;
  const assignedRes = await fetch(assignedUrl, {
    headers: { Authorization: `Bearer ${userToken}` },
  });
  if (assignedRes.ok) {
    const assignedData = (await assignedRes.json()) as {
      data?: Array<{ id: string; username?: string }>;
    };
    const ig = assignedData.data?.[0];
    if (ig?.id) {
      return {
        accessToken: userToken,
        igAccountId: ig.id,
        igUsername: ig.username,
      };
    }
  }

  // 2. Fallback: Discover linked Facebook Page + Instagram Business Account
  const accountsUrl = `https://graph.facebook.com/${params.apiVersion}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,name}&limit=20`;
  const accountsRes = await fetch(accountsUrl, {
    headers: { Authorization: `Bearer ${userToken}` },
  });

  if (accountsRes.ok) {
    const accountsData = (await accountsRes.json()) as {
      data?: Array<{
        id: string;
        name?: string;
        access_token?: string;
        instagram_business_account?: {
          id: string;
          username?: string;
          name?: string;
        };
      }>;
    };

    const withIg = accountsData.data?.find((p) => Boolean(p.instagram_business_account?.id));
    if (withIg?.instagram_business_account) {
      return {
        accessToken: withIg.access_token || userToken,
        igAccountId: withIg.instagram_business_account.id,
        igUsername: withIg.instagram_business_account.username,
        pageId: withIg.id,
      };
    }
  }

  // Fallback: query /me directly in case token is scoped directly to Instagram node
  const meRes = await fetch(
    `https://graph.facebook.com/${params.apiVersion}/me?fields=id,name`,
    { headers: { Authorization: `Bearer ${userToken}` } }
  );
  const meData = await parseMetaResponse<{ id: string; name?: string }>(meRes);
  return {
    accessToken: userToken,
    igAccountId: meData.id,
    igUsername: meData.name,
  };
}

/**
 * Resolves an Instagram Reel/Post URL (e.g. https://www.instagram.com/reel/CpvVDFpjW7x/)
 * into the real numeric Instagram Media ID using the connected account's media list.
 */
export async function resolveTargetMediaReference(
  config: MetaApiConfig,
  rawTargetId: string | null | undefined,
  rawLabel: string | undefined
): Promise<{ targetMediaId: string | null; targetMediaLabel: string | undefined }> {
  const trimmed = rawTargetId?.trim() || "";
  if (!trimmed || trimmed === "*") {
    return { targetMediaId: trimmed || null, targetMediaLabel: rawLabel };
  }

  const urlMatch = trimmed.match(/instagram\.com\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/i);
  if (!urlMatch || !config.accessToken || !config.igAccountId) {
    return { targetMediaId: trimmed, targetMediaLabel: rawLabel };
  }

  const shortcode = urlMatch[1];
  try {
    const items = await fetchInstagramMedia(config);
    const matched = items.find((m) => m.permalink?.includes(`/${shortcode}`));
    if (matched) {
      const captionLabel = matched.caption?.trim().slice(0, 38);
      return {
        targetMediaId: matched.id,
        targetMediaLabel:
          rawLabel && rawLabel !== "Specific Reel / Post"
            ? rawLabel
            : captionLabel || `Reel ${shortcode}`,
      };
    }
  } catch {
    // Keep original if media fetch fails
  }

  return { targetMediaId: trimmed, targetMediaLabel: rawLabel };
}

/**
 * Exchanges an Instagram OAuth authorization code for a short-lived and 60-day long-lived token.
 */
export async function exchangeInstagramOAuthCode(params: {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  code: string;
}): Promise<{ accessToken: string; userId: string }> {
  const form = new URLSearchParams({
    client_id: params.clientId,
    client_secret: params.clientSecret,
    grant_type: "authorization_code",
    redirect_uri: params.redirectUri,
    code: params.code,
  });

  const shortRes = await fetch("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    body: form,
  });

  const shortData = await parseMetaResponse<{
    access_token: string;
    user_id: string | number;
  }>(shortRes);

  const longUrl = new URL("https://graph.instagram.com/access_token");
  longUrl.searchParams.set("grant_type", "ig_exchange_token");
  longUrl.searchParams.set("client_secret", params.clientSecret);
  longUrl.searchParams.set("access_token", shortData.access_token);

  const longRes = await fetch(longUrl.toString());
  if (longRes.ok) {
    const longData = (await longRes.json()) as { access_token?: string };
    if (longData.access_token) {
      return {
        accessToken: longData.access_token,
        userId: String(shortData.user_id),
      };
    }
  }

  return {
    accessToken: shortData.access_token,
    userId: String(shortData.user_id),
  };
}
