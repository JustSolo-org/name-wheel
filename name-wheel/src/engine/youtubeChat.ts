/**
 * youtubeChat.ts — YouTube Data API v3 live chat helpers.
 *
 * Read-only client-side polling using the streamer's own API key
 * stored only in browser localStorage. Zero backend required.
 */

export type TriggerMatchMode = 'exact' | 'startsWith' | 'contains';

export interface YouTubeChatAuthorMessage {
  id: string;
  channelId: string;
  displayName: string;
  text: string;
}

export interface LiveChatPollResult {
  messages: YouTubeChatAuthorMessage[];
  nextPageToken: string | null;
  pollingIntervalMs: number;
}

/**
 * Extracts an 11-character YouTube video ID from a URL or raw ID string.
 */
export function extractYouTubeVideoId(raw: string): string | null {
  const input = raw.trim();
  if (!input) return null;

  // Raw 11-char video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(input)) {
    return input;
  }

  try {
    const url = new URL(input.startsWith('http') ? input : `https://${input}`);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0] ?? '';
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'studio.youtube.com') {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;

      const parts = url.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => p === 'live' || p === 'shorts' || p === 'embed' || p === 'video');
      if (markerIdx !== -1) {
        const candidate = parts[markerIdx + 1] ?? '';
        if (/^[a-zA-Z0-9_-]{11}$/.test(candidate)) return candidate;
      }
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Checks whether a chat message matches the editable trigger word/phrase.
 * Always case-insensitive and whitespace-trimmed.
 */
export function matchesTrigger(
  message: string,
  trigger: string,
  mode: TriggerMatchMode
): boolean {
  const cleanTrigger = trigger.trim().toLowerCase();
  if (!cleanTrigger) return false;

  const cleanMessage = message.trim().toLowerCase();
  if (!cleanMessage) return false;

  if (mode === 'exact') {
    return cleanMessage === cleanTrigger;
  }
  if (mode === 'startsWith') {
    if (cleanMessage === cleanTrigger) return true;
    return (
      cleanMessage.startsWith(cleanTrigger) &&
      /\s/.test(cleanMessage.charAt(cleanTrigger.length))
    );
  }
  // 'contains'
  return cleanMessage.includes(cleanTrigger);
}

/**
 * Looks up the activeLiveChatId for a public YouTube livestream (costs 1 quota unit).
 */
export async function fetchActiveLiveChatId(
  videoId: string,
  apiKey: string,
  signal?: AbortSignal
): Promise<{ liveChatId: string; title: string }> {
  const url = new URL('https://www.googleapis.com/youtube/v3/videos');
  url.searchParams.set('part', 'liveStreamingDetails,snippet');
  url.searchParams.set('id', videoId);
  url.searchParams.set('key', apiKey);

  const res = await fetch(url.toString(), { signal });
  const data = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    items?: Array<{
      snippet?: { title?: string };
      liveStreamingDetails?: { activeLiveChatId?: string };
    }>;
  };

  if (!res.ok) {
    throw new Error(data.error?.message || `YouTube API error (${res.status})`);
  }

  const item = data.items?.[0];
  if (!item) {
    throw new Error('Livestream not found. Check the URL or Video ID.');
  }

  const liveChatId = item.liveStreamingDetails?.activeLiveChatId;
  if (!liveChatId) {
    throw new Error('This video does not have an active live chat right now.');
  }

  return {
    liveChatId,
    title: item.snippet?.title || videoId,
  };
}

/**
 * Fetches recent live chat messages (costs 5 quota units per call).
 */
export async function fetchLiveChatMessages(
  liveChatId: string,
  apiKey: string,
  pageToken?: string | null,
  signal?: AbortSignal
): Promise<LiveChatPollResult> {
  const url = new URL('https://www.googleapis.com/youtube/v3/liveChat/messages');
  url.searchParams.set('liveChatId', liveChatId);
  url.searchParams.set('part', 'snippet,authorDetails');
  url.searchParams.set('maxResults', '200');
  url.searchParams.set('key', apiKey);
  if (pageToken) {
    url.searchParams.set('pageToken', pageToken);
  }

  const res = await fetch(url.toString(), { signal });
  const data = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    nextPageToken?: string;
    pollingIntervalMillis?: number;
    items?: Array<{
      id?: string;
      snippet?: { displayMessage?: string };
      authorDetails?: { channelId?: string; displayName?: string };
    }>;
  };

  if (!res.ok) {
    throw new Error(data.error?.message || `YouTube chat poll failed (${res.status})`);
  }

  const messages: YouTubeChatAuthorMessage[] = [];
  for (const item of data.items ?? []) {
    const text = item.snippet?.displayMessage ?? '';
    const displayName = item.authorDetails?.displayName ?? '';
    const channelId = item.authorDetails?.channelId ?? '';
    if (!displayName || !text) continue;
    messages.push({
      id: item.id ?? '',
      channelId,
      displayName,
      text,
    });
  }

  return {
    messages,
    nextPageToken: data.nextPageToken ?? null,
    pollingIntervalMs: Math.max(5_000, data.pollingIntervalMillis ?? 10_000),
  };
}
