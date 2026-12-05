// Exposed to clients in /docs/constants
export const MotditConstants = {
  WORD_LENGTH_MIN: 5,
  WORD_LENGTH_MAX: 8,
  MAX_TRIES: 6,
  GAMES_PER_REQUEST_MAX: 200,
  // Games returned by a full sync, and threshold above which a delta sync
  // falls back to a full one
  SYNC_GAMES_MAX: 200,
  DURATION_SECONDS_MAX: 86_400,
  // Device clocks drift: dates slightly in the future are accepted
  FUTURE_TOLERANCE_SECONDS: 300,
  // receivedAt is the insert transaction start: serverTime is moved back so a
  // game committed during a sync read is returned by the next sync
  SYNC_OVERLAP_SECONDS: 5,
  // Score formula (version 1): round((100·L + 50·R + max(0, 300 − T)) × B)
  SCORE_VERSION: 1,
  SCORE_POINTS_PER_LETTER: 100,
  SCORE_POINTS_PER_REMAINING_TRY: 50,
  SCORE_SPEED_BONUS_SECONDS: 300,
  SCORE_NO_FIRST_LETTER_MULTIPLIER: 1.2,
} as const;
