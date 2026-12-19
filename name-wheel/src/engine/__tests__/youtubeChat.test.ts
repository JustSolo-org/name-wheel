import { describe, it, expect } from 'vitest';
import { extractYouTubeVideoId, matchesTrigger } from '../youtubeChat';

describe('youtubeChat.ts', () => {
  it('extracts 11-char video IDs from common YouTube URL formats and raw IDs', () => {
    expect(extractYouTubeVideoId('dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5s')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/live/dQw4w9WgXcQ?feature=share')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('not-a-valid-url')).toBeNull();
    expect(extractYouTubeVideoId('')).toBeNull();
  });

  it('matches trigger words according to exact, startsWith, and contains modes', () => {
    expect(matchesTrigger('  !JOIN  ', '!join', 'exact')).toBe(true);
    expect(matchesTrigger('!join me', '!join', 'exact')).toBe(false);

    expect(matchesTrigger('!join', '!join', 'startsWith')).toBe(true);
    expect(matchesTrigger('!join please', '!join', 'startsWith')).toBe(true);
    expect(matchesTrigger('!joining', '!join', 'startsWith')).toBe(false);

    expect(matchesTrigger('hey !join now', '!join', 'contains')).toBe(true);
    expect(matchesTrigger('hello chat', '!join', 'contains')).toBe(false);
    expect(matchesTrigger('!join', '   ', 'contains')).toBe(false);
  });
});
