import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Play, RotateCcw, Square } from 'lucide-react';
import { STORAGE_PREFIX } from '../constants';
import {
  extractYouTubeVideoId,
  fetchActiveLiveChatId,
  fetchLiveChatMessages,
  matchesTrigger,
  type TriggerMatchMode,
} from '../engine/youtubeChat';
import { useEntriesStore } from '../store/entriesStore';
import { useSpinUiStore } from '../store/spinUiStore';
import { toast } from '../store/toastStore';

const API_KEY_STORAGE = `${STORAGE_PREFIX}:yt_api_key`;
const TRIGGER_STORAGE = `${STORAGE_PREFIX}:yt_trigger`;
const VIDEO_STORAGE = `${STORAGE_PREFIX}:yt_video`;

type ChatStatus = 'idle' | 'connecting' | 'listening' | 'error';

export function LiveChatPanel() {
  const [apiKey, setApiKey] = useState(() => {
    try {
      return localStorage.getItem(API_KEY_STORAGE) ?? '';
    } catch {
      return '';
    }
  });
  const [videoInput, setVideoInput] = useState(() => {
    try {
      return localStorage.getItem(VIDEO_STORAGE) ?? '';
    } catch {
      return '';
    }
  });
  const [trigger, setTrigger] = useState(() => {
    try {
      return localStorage.getItem(TRIGGER_STORAGE) ?? '!join';
    } catch {
      return '!join';
    }
  });
  const [matchMode, setMatchMode] = useState<TriggerMatchMode>('exact');
  const [uniquePerViewer, setUniquePerViewer] = useState(true);
  const [pollSeconds, setPollSeconds] = useState(15);
  const [showKey, setShowKey] = useState(false);

  const [status, setStatus] = useState<ChatStatus>('idle');
  const [streamTitle, setStreamTitle] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [joinedCount, setJoinedCount] = useState(0);
  const [queuedCount, setQueuedCount] = useState(0);
  const [pollsUsed, setPollsUsed] = useState(0);

  // Refs so polling reads latest editable keyword/options without restarting connection
  const triggerRef = useRef(trigger);
  const matchModeRef = useRef(matchMode);
  const uniqueRef = useRef(uniquePerViewer);
  const pollMsRef = useRef(pollSeconds * 1000);
  const seenChannelsRef = useRef<Set<string>>(new Set());
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const pendingNamesRef = useRef<string[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeRef = useRef(false);

  useEffect(() => {
    triggerRef.current = trigger;
    try {
      localStorage.setItem(TRIGGER_STORAGE, trigger);
    } catch {
      // ignore storage quota errors
    }
  }, [trigger]);

  useEffect(() => {
    matchModeRef.current = matchMode;
  }, [matchMode]);

  useEffect(() => {
    uniqueRef.current = uniquePerViewer;
  }, [uniquePerViewer]);

  useEffect(() => {
    pollMsRef.current = pollSeconds * 1000;
  }, [pollSeconds]);

  useEffect(() => {
    try {
      if (apiKey.trim()) localStorage.setItem(API_KEY_STORAGE, apiKey.trim());
      else localStorage.removeItem(API_KEY_STORAGE);
    } catch {
      // ignore
    }
  }, [apiKey]);

  useEffect(() => {
    try {
      localStorage.setItem(VIDEO_STORAGE, videoInput);
    } catch {
      // ignore
    }
  }, [videoInput]);

  // Flush queued chat entries cleanly once a spin finishes (zero mid-spin React/canvas churn)
  const spinPhase = useSpinUiStore((s) => s.phase);
  useEffect(() => {
    if (spinPhase === 'spinning' || pendingNamesRef.current.length === 0) return;
    const batch = pendingNamesRef.current;
    pendingNamesRef.current = [];
    setQueuedCount(0);
    const res = useEntriesStore.getState().addMany(batch);
    if (res.added > 0) {
      setJoinedCount((c) => c + res.added);
    }
  }, [spinPhase]);

  const stopPolling = () => {
    activeRef.current = false;
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    abortRef.current?.abort();
    abortRef.current = null;
    setStatus('idle');
  };

  useEffect(() => {
    return () => {
      activeRef.current = false;
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const startPolling = async () => {
    const cleanKey = apiKey.trim();
    if (!cleanKey) {
      setErrorMsg('Enter your YouTube Data API v3 key.');
      setStatus('error');
      return;
    }
    const videoId = extractYouTubeVideoId(videoInput);
    if (!videoId) {
      setErrorMsg('Enter a valid YouTube livestream URL or 11-character Video ID.');
      setStatus('error');
      return;
    }
    if (!trigger.trim()) {
      setErrorMsg('Enter a trigger word (for example: !join).');
      setStatus('error');
      return;
    }

    stopPolling();
    activeRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus('connecting');
    setErrorMsg('');

    try {
      const { liveChatId, title } = await fetchActiveLiveChatId(videoId, cleanKey, controller.signal);
      if (!activeRef.current) return;

      setStreamTitle(title);
      setStatus('listening');
      toast.success(`Connected to live chat: ${title}`);

      let pageToken: string | null = null;
      let isFirstPoll = true;

      const pollOnce = async () => {
        if (!activeRef.current) return;
        try {
          const result = await fetchLiveChatMessages(liveChatId, cleanKey, pageToken, controller.signal);
          if (!activeRef.current) return;

          pageToken = result.nextPageToken;
          setPollsUsed((p) => p + 1);

          // On the initial poll, record existing message IDs so old chat doesn't flood the wheel
          if (isFirstPoll) {
            isFirstPoll = false;
            for (const msg of result.messages) {
              if (msg.id) seenMsgIdsRef.current.add(msg.id);
            }
          } else {
            const matchedNames: string[] = [];
            for (const msg of result.messages) {
              if (msg.id && seenMsgIdsRef.current.has(msg.id)) continue;
              if (msg.id) seenMsgIdsRef.current.add(msg.id);

              if (!matchesTrigger(msg.text, triggerRef.current, matchModeRef.current)) continue;

              const dedupeKey = msg.channelId || msg.displayName.toLowerCase();
              if (uniqueRef.current && seenChannelsRef.current.has(dedupeKey)) continue;

              seenChannelsRef.current.add(dedupeKey);
              matchedNames.push(msg.displayName);
            }

            if (matchedNames.length > 0) {
              if (useSpinUiStore.getState().phase === 'spinning') {
                pendingNamesRef.current.push(...matchedNames);
                setQueuedCount(pendingNamesRef.current.length);
              } else {
                const res = useEntriesStore.getState().addMany(matchedNames);
                if (res.added > 0) {
                  setJoinedCount((c) => c + res.added);
                }
              }
            }
          }

          const delay = Math.max(pollMsRef.current, result.pollingIntervalMs);
          timerRef.current = setTimeout(() => void pollOnce(), delay);
        } catch (err) {
          if (!activeRef.current || controller.signal.aborted) return;
          const message = err instanceof Error ? err.message : String(err);
          setErrorMsg(message);
          setStatus('error');
          activeRef.current = false;
          toast.error(`Live chat stopped: ${message}`);
        }
      };

      void pollOnce();
    } catch (err) {
      if (!activeRef.current || controller.signal.aborted) return;
      const message = err instanceof Error ? err.message : String(err);
      setErrorMsg(message);
      setStatus('error');
      activeRef.current = false;
    }
  };

  const resetSeen = () => {
    seenChannelsRef.current.clear();
    seenMsgIdsRef.current.clear();
    pendingNamesRef.current = [];
    setJoinedCount(0);
    setQueuedCount(0);
    toast.info('Viewer history reset — viewers can join again.');
  };

  const isRunning = status === 'connecting' || status === 'listening';
  const estHours = ((10_000 / 5) * pollSeconds / 3600).toFixed(1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: 'var(--color-surface)' }}>
      <div className="panel-header">
        <h2 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 650, color: 'var(--color-text)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          YouTube Live Chat
          <span
            className="count-pill"
            style={
              status === 'listening'
                ? { backgroundColor: 'rgba(21, 128, 61, 0.14)', color: 'var(--color-success)' }
                : undefined
            }
          >
            {status === 'listening'
              ? 'Live'
              : status === 'connecting'
                ? 'Connecting'
                : status === 'error'
                  ? 'Error'
                  : 'Idle'}
          </span>
        </h2>
        <button
          type="button"
          className="btn-secondary"
          onClick={resetSeen}
          title="Reset tracked viewers so they can enter again"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', padding: '4px 9px' }}
        >
          <RotateCcw size={13} /> Reset
        </button>
      </div>

      <div className="panel-content" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', fontSize: '0.88rem' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontWeight: 600 }}>Trigger word (editable live)</span>
          <input
            type="text"
            value={trigger}
            onChange={(e) => setTrigger(e.target.value)}
            placeholder="!join"
            style={{ padding: '7px 10px', borderRadius: 'var(--radius-sm)' }}
          />
        </label>

        <div style={{ display: 'flex', gap: '0.6rem' }}>
          <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ fontWeight: 600 }}>Match mode</span>
            <select
              value={matchMode}
              onChange={(e) => setMatchMode(e.target.value as TriggerMatchMode)}
              style={{ padding: '7px 8px', borderRadius: 'var(--radius-sm)' }}
            >
              <option value="exact">Exact message</option>
              <option value="startsWith">Starts with</option>
              <option value="contains">Contains word</option>
            </select>
          </label>

          <label style={{ width: '96px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ fontWeight: 600 }}>Poll every</span>
            <select
              value={pollSeconds}
              onChange={(e) => setPollSeconds(Number(e.target.value))}
              style={{ padding: '7px 8px', borderRadius: 'var(--radius-sm)' }}
            >
              <option value={10}>10 sec</option>
              <option value={15}>15 sec</option>
              <option value={30}>30 sec</option>
            </select>
          </label>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={uniquePerViewer}
            onChange={(e) => setUniquePerViewer(e.target.checked)}
          />
          <span>One entry per viewer (dedupe by channel ID)</span>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontWeight: 600 }}>Livestream URL or Video ID</span>
          <input
            type="text"
            value={videoInput}
            disabled={isRunning}
            onChange={(e) => setVideoInput(e.target.value)}
            placeholder="https://youtube.com/live/..."
            style={{ padding: '7px 10px', borderRadius: 'var(--radius-sm)' }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontWeight: 600 }}>YouTube Data API v3 key</span>
          <div style={{ display: 'flex', gap: '6px' }}>
            <input
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              disabled={isRunning}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Paste key (stored only in this browser)"
              style={{ flex: 1, minWidth: 0, padding: '7px 10px', borderRadius: 'var(--radius-sm)' }}
            />
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowKey((s) => !s)}
              aria-label={showKey ? 'Hide API key' : 'Show API key'}
              style={{ padding: '6px 9px' }}
            >
              {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          <span style={{ fontSize: '0.76rem', color: 'var(--color-text-dim)' }}>
            Free quota covers ~{estHours} hrs/day at {pollSeconds}s polling. Key stays in your browser only.
          </span>
        </label>

        <div style={{ display: 'flex', gap: '8px', marginTop: '2px' }}>
          {isRunning ? (
            <button
              type="button"
              className="btn-danger"
              onClick={stopPolling}
              style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
            >
              <Square size={14} /> Stop listening
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary"
              onClick={() => void startPolling()}
              style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
            >
              <Play size={14} /> Start listening
            </button>
          )}
        </div>

        {errorMsg && (
          <div
            style={{
              padding: '8px 10px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'var(--color-accent-soft)',
              color: 'var(--color-accent)',
              fontSize: '0.82rem',
              lineHeight: 1.4,
            }}
          >
            {errorMsg}
          </div>
        )}

        <div
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'var(--color-surface-2)',
            border: '1px solid var(--color-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            fontSize: '0.82rem',
          }}
        >
          {streamTitle && (
            <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={streamTitle}>
              {streamTitle}
            </div>
          )}
          <div className="tabular" style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-text-dim)' }}>
            <span>Joined this session</span>
            <strong style={{ color: 'var(--color-text)' }}>{joinedCount}</strong>
          </div>
          {queuedCount > 0 && (
            <div className="tabular" style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-text-dim)' }}>
              <span>Queued (mid-spin)</span>
              <strong style={{ color: 'var(--color-accent)' }}>{queuedCount}</strong>
            </div>
          )}
          <div className="tabular" style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-text-dim)' }}>
            <span>API polls used</span>
            <span>{pollsUsed} (~{pollsUsed * 5} units)</span>
          </div>
        </div>
      </div>
    </div>
  );
}
