import { signal } from '@angular/core';

const PL25_PHOTO_REGEX =
  /^https:\/\/resources\.premierleague\.com\/premierleague25\/photos\/players\/\d+x\d+\/(\d+)\.png$/i;
const LEGACY_PL_PHOTO_REGEX =
  /^https:\/\/resources\.premierleague\.com\/premierleague\/photos\/players\/\d+x\d+\/p(\d+)\.png$/i;

export const PL_MISSING_PHOTO_URL =
  'https://resources.premierleague.com/premierleague/photos/players/110x140/Photo-Missing.png';

/**
 * Builds the primary Premier League 2025/26+ CDN URL from an FPL `photo` field (e.g. "435997.jpg").
 */
export function getFplPlayerPhotoUrl(photo: string): string {
  const photoId = (photo || '').replace(/\.(jpg|jpeg|png)$/i, '').replace(/^p/i, '');
  return `https://resources.premierleague.com/premierleague25/photos/players/110x140/${photoId}.png`;
}

/**
 * Given a Premier League photo URL that failed to load, returns the alternate CDN URL to try next
 * (switches between the `premierleague25` bucket and the legacy `/premierleague/` bucket).
 */
export function getFallbackPlayerPhotoUrl(currentUrl: string): string | null {
  const pl25Match = currentUrl.match(PL25_PHOTO_REGEX);
  if (pl25Match) {
    return `https://resources.premierleague.com/premierleague/photos/players/250x250/p${pl25Match[1]}.png`;
  }

  const legacyMatch = currentUrl.match(LEGACY_PL_PHOTO_REGEX);
  if (legacyMatch) {
    return `https://resources.premierleague.com/premierleague25/photos/players/110x140/${legacyMatch[1]}.png`;
  }

  return null;
}

/**
 * Returns 1–2 uppercase initials for a player's avatar fallback badge.
 */
export function getPlayerInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export interface PhotoFallbackTracker {
  resolveUrl(originalUrl: string | null | undefined): string | null;
  handleError(originalUrl: string | null | undefined): void;
}

/**
 * Signal-backed per-component avatar fallback tracker.
 * Stage 0: original URL -> Stage 1: alternate PL CDN URL (if applicable) -> Stage 2: null (render initials/position badge).
 */
export function createPhotoFallbackState(): PhotoFallbackTracker {
  const stageByUrl = signal<ReadonlyMap<string, number>>(new Map());

  return {
    resolveUrl(originalUrl: string | null | undefined): string | null {
      const normalized = (originalUrl || '').trim();
      if (!normalized) return null;

      const stage = stageByUrl().get(normalized) ?? 0;
      if (stage === 0) return normalized;
      if (stage === 1) return getFallbackPlayerPhotoUrl(normalized);
      return null;
    },

    handleError(originalUrl: string | null | undefined): void {
      const normalized = (originalUrl || '').trim();
      if (!normalized) return;

      stageByUrl.update((prev) => {
        const currentStage = prev.get(normalized) ?? 0;
        const nextStage =
          currentStage === 0 && getFallbackPlayerPhotoUrl(normalized) !== null ? 1 : 2;
        if (currentStage === nextStage) return prev;

        const next = new Map(prev);
        next.set(normalized, nextStage);
        return next;
      });
    },
  };
}
