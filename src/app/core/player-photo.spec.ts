import { describe, expect, it } from 'vitest';
import {
  createPhotoFallbackState,
  getFallbackPlayerPhotoUrl,
  getFplPlayerPhotoUrl,
  getPlayerInitials,
} from './player-photo';

describe('player-photo helpers', () => {
  it('builds premierleague25 110x140 URLs from FPL photo filenames', () => {
    expect(getFplPlayerPhotoUrl('435997.jpg')).toBe(
      'https://resources.premierleague.com/premierleague25/photos/players/110x140/435997.png',
    );
    expect(getFplPlayerPhotoUrl('p494521.png')).toBe(
      'https://resources.premierleague.com/premierleague25/photos/players/110x140/494521.png',
    );
  });

  it('switches between premierleague25 and legacy premierleague CDN URLs on fallback', () => {
    expect(
      getFallbackPlayerPhotoUrl(
        'https://resources.premierleague.com/premierleague25/photos/players/110x140/200641.png',
      ),
    ).toBe('https://resources.premierleague.com/premierleague/photos/players/250x250/p200641.png');

    expect(
      getFallbackPlayerPhotoUrl(
        'https://resources.premierleague.com/premierleague/photos/players/250x250/p435997.png',
      ),
    ).toBe('https://resources.premierleague.com/premierleague25/photos/players/110x140/435997.png');

    expect(getFallbackPlayerPhotoUrl('https://example.com/custom.png')).toBeNull();
  });

  it('computes clean player initials', () => {
    expect(getPlayerInitials('Okafor')).toBe('OK');
    expect(getPlayerInitials('Noah Okafor')).toBe('NO');
    expect(getPlayerInitials('Virgil van Dijk')).toBe('VD');
    expect(getPlayerInitials('')).toBe('?');
  });

  it('tracks fallback progression from primary -> alternate -> null', () => {
    const tracker = createPhotoFallbackState();
    const pl25Url =
      'https://resources.premierleague.com/premierleague25/photos/players/110x140/645618.png';

    expect(tracker.resolveUrl(pl25Url)).toBe(pl25Url);

    tracker.handleError(pl25Url);
    expect(tracker.resolveUrl(pl25Url)).toBe(
      'https://resources.premierleague.com/premierleague/photos/players/250x250/p645618.png',
    );

    tracker.handleError(pl25Url);
    expect(tracker.resolveUrl(pl25Url)).toBeNull();

    // Non-PL URLs skip directly to null on first error
    const customUrl = 'https://example.com/missing.png';
    expect(tracker.resolveUrl(customUrl)).toBe(customUrl);
    tracker.handleError(customUrl);
    expect(tracker.resolveUrl(customUrl)).toBeNull();
  });
});
