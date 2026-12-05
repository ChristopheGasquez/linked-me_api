export const MotditResponseCodes = {
  // ─── Mot Dit — game rejections (POST /motdit/games) ─────
  MOTDIT_GAME_INVALID: 'motdit.game.invalid',
  MOTDIT_GAME_INVALID_WORD: 'motdit.game.invalid_word',
  MOTDIT_GAME_INVALID_GUESS_COUNT: 'motdit.game.invalid_guess_count',
  MOTDIT_GAME_INCONSISTENT_RESULT: 'motdit.game.inconsistent_result',
  MOTDIT_GAME_FIRST_LETTER_MISMATCH: 'motdit.game.first_letter_mismatch',
  MOTDIT_GAME_PLAYED_AT_IN_FUTURE: 'motdit.game.played_at_in_future',
  MOTDIT_GAME_UNSUPPORTED_SCORE_VERSION:
    'motdit.game.unsupported_score_version',
  MOTDIT_GAME_ID_CONFLICT: 'motdit.game.id_conflict',

  // ─── Mot Dit — errors ────────────────────────────────────
  MOTDIT_CYCLE_RESET_AT_IN_FUTURE: 'motdit.cycle.reset_at_in_future',

  // ─── Mot Dit — success ───────────────────────────────────
  MOTDIT_DATA_DELETED: 'motdit.data.deleted',
} as const;
