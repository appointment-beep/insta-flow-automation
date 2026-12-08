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
  const url = `https://graph.facebook.com/${params.config.apiVersion}/${encodeURIComponent(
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
  const targetAccount = opts.config.igAccountId || "me";
  const url = `https://graph.facebook.com/${opts.config.apiVersion}/${encodeURIComponent(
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
 * Tests the configured Instagram Access Token & Account ID against the Graph API.
 */
export async function verifyInstagramConnection(config: MetaApiConfig): Promise<{
  id: string;
  username?: string;
  name?: string;
}> {
  const node = config.igAccountId || "me";
  const url = `https://graph.facebook.com/${config.apiVersion}/${encodeURIComponent(
    node
  )}?fields=id,username,name`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
    },
  });

  return parseMetaResponse<{ id: string; username?: string; name?: string }>(res);
}

/**
 * Fetches recent Instagram posts/reels so users can bind comment rules to specific media IDs.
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
  const node = config.igAccountId || "me";
  const url = `https://graph.facebook.com/${config.apiVersion}/${encodeURIComponent(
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
