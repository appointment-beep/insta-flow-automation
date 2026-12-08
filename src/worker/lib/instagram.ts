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

  return parseMetaResponse<{ message_id?: string; recipient_id?: string }>(res);
}

/**
 * Tests the configured Instagram Access Token & auto-discovers Account ID + username.
 * Supports both Instagram Login tokens (`IG...`) and Facebook Graph tokens (`EAA...`).
 */
export async function verifyInstagramConnection(config: MetaApiConfig): Promise<{
  id: string;
  username?: string;
  name?: string;
}> {
  const origin = resolveGraphOrigin(config.accessToken);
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
 * Fetches recent Instagram posts/reels so users can pick a post visually in the Rule Editor.
 */
export async function fetchInstagramMedia(config: MetaApiConfig): Promise<
  Array<{
    id: string;
    caption?: string;
    media_type?: string;
    permalink?: string;
    timestamp?: string;
  }>
> {
  const origin = resolveGraphOrigin(config.accessToken);
  const node = config.igAccountId || "me";
  const url = `${origin}/${config.apiVersion}/${encodeURIComponent(
    node
  )}/media?fields=id,caption,media_type,permalink,timestamp&limit=12`;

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
      permalink?: string;
      timestamp?: string;
    }>;
  }>(res);

  return payload.data ?? [];
}

/**
 * Exchanges an Instagram OAuth authorization code for a short-lived and long-lived token.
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

  // Attempt exchange for 60-day long-lived token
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
