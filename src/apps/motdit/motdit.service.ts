import { Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import { paginate } from '../../common/pagination/index.js';
import { flattenValidationErrors } from '../../common/validators/validation-exception.factory.js';
import { MotditConstants as C } from './motdit.constants.js';
import { MotditResponseCodes as Codes } from './motdit.response-codes.js';
import { computeScore, gameRuleError, isInFuture } from './motdit-rules.js';
import { motditBadRequest } from './motdit-errors.js';
import { computeStats, playedWords } from './motdit-stats.js';
import { motditCycleSelect, motditGameSelect } from './motdit.selects.js';
import { MotditGameDto } from './dto/motdit-game.dto.js';
import type { MotditCycleParamsDto } from './dto/motdit-cycle.dto.js';
import type {
  FindMotditGamesQueryDto,
  MotditFilterQueryDto,
} from './dto/motdit-query.dto.js';

type RejectedGame = { id: string | null; code: string; params?: object };

const readableId = (item: object): string | null => {
  const { id } = item as { id?: unknown };
  return typeof id === 'string' ? id : null;
};

@Injectable()
export class MotditService {
  constructor(private prisma: PrismaService) {}

  async saveGames(ownerId: string, items: object[]) {
    const now = new Date();
    const duplicates: string[] = [];
    const rejected: RejectedGame[] = [];
    const valid = new Map<string, MotditGameDto>();

    for (const item of items) {
      const game = plainToInstance(MotditGameDto, item);
      const errors = await validate(game, { whitelist: true });
      if (errors.length) {
        rejected.push({
          id: readableId(item),
          code: Codes.MOTDIT_GAME_INVALID,
          params: {
            fields: flattenValidationErrors(errors).map(({ key, code }) => ({
              key,
              code,
            })),
          },
        });
        continue;
      }
      const ruleError = gameRuleError(game, now);
      if (ruleError) {
        rejected.push({ id: game.id, ...ruleError });
      } else if (valid.has(game.id)) {
        duplicates.push(game.id);
      } else {
        valid.set(game.id, game);
      }
    }

    const existing = await this.prisma.motditGame.findMany({
      where: { id: { in: [...valid.keys()] } },
      select: { id: true, ownerId: true },
    });
    for (const { id, ownerId: existingOwnerId } of existing) {
      valid.delete(id);
      if (existingOwnerId === ownerId) {
        duplicates.push(id);
      } else {
        rejected.push({ id, code: Codes.MOTDIT_GAME_ID_CONFLICT });
      }
    }

    const games = [...valid.values()];
    // skipDuplicates: a concurrent upload of the same game must not fail the batch
    await this.prisma.motditGame.createMany({
      data: games.map((game) => ({
        id: game.id,
        ownerId,
        lang: game.lang,
        wordLength: game.wordLength,
        word: game.word,
        result: game.result,
        guesses: game.guesses,
        firstLetterGiven: game.firstLetterGiven,
        durationSeconds: game.durationSeconds,
        score: computeScore(game),
        scoreVersion: game.scoreVersion,
        fromGuest: game.fromGuest,
        playedAt: game.playedAt,
      })),
      skipDuplicates: true,
    });

    return { accepted: games.map((g) => g.id), duplicates, rejected };
  }

  async saveCycle(
    ownerId: string,
    { lang, wordLength }: MotditCycleParamsDto,
    resetAt: Date,
  ) {
    if (isInFuture(resetAt, new Date())) {
      throw motditBadRequest(Codes.MOTDIT_CYCLE_RESET_AT_IN_FUTURE, {
        toleranceSeconds: C.FUTURE_TOLERANCE_SECONDS,
      });
    }
    const key = { ownerId, lang, wordLength };
    const receivedAt = new Date();
    // The cycle only moves forward: an older reset arriving late is ignored
    const [, , cycle] = await this.prisma.$transaction([
      this.prisma.motditWordCycle.upsert({
        where: { ownerId_lang_wordLength: key },
        create: { ...key, resetAt, receivedAt },
        update: {},
      }),
      this.prisma.motditWordCycle.updateMany({
        where: { ...key, resetAt: { lt: resetAt } },
        data: { resetAt, receivedAt },
      }),
      this.prisma.motditWordCycle.findUniqueOrThrow({
        where: { ownerId_lang_wordLength: key },
        select: motditCycleSelect,
      }),
    ]);
    return cycle;
  }

  async sync(ownerId: string, since?: Date) {
    // Moved back: a game inserted while we read is sent again next time (the app dedupes by id)
    const serverTime = new Date(Date.now() - C.SYNC_OVERLAP_SECONDS * 1000);
    if (since) {
      const [reset, games, cycles] = await Promise.all([
        this.prisma.motditPlayerReset.findUnique({ where: { ownerId } }),
        this.prisma.motditGame.findMany({
          where: { ownerId, receivedAt: { gte: since } },
          orderBy: { playedAt: 'desc' },
          take: C.SYNC_GAMES_MAX + 1,
          select: motditGameSelect,
        }),
        this.prisma.motditWordCycle.findMany({
          where: { ownerId, receivedAt: { gte: since } },
          orderBy: [{ lang: 'asc' }, { wordLength: 'asc' }],
          select: motditCycleSelect,
        }),
      ]);
      const resetSince = reset !== null && reset.resetAt >= since;
      if (!resetSince && games.length <= C.SYNC_GAMES_MAX) {
        return { serverTime, full: false, games, cycles };
      }
    }
    return this.fullSync(ownerId, serverTime);
  }

  private async fullSync(ownerId: string, serverTime: Date) {
    const [games, cycles, playedGames] = await Promise.all([
      this.prisma.motditGame.findMany({
        where: { ownerId },
        orderBy: { playedAt: 'desc' },
        take: C.SYNC_GAMES_MAX,
        select: motditGameSelect,
      }),
      this.prisma.motditWordCycle.findMany({
        where: { ownerId },
        orderBy: [{ lang: 'asc' }, { wordLength: 'asc' }],
        select: motditCycleSelect,
      }),
      this.prisma.motditGame.findMany({
        where: { ownerId },
        orderBy: [{ lang: 'asc' }, { wordLength: 'asc' }, { playedAt: 'asc' }],
        select: { lang: true, wordLength: true, word: true, playedAt: true },
      }),
    ]);
    return {
      serverTime,
      full: true,
      games,
      cycles,
      played: playedWords(playedGames, cycles),
    };
  }

  async stats(ownerId: string, { lang, wordLength }: MotditFilterQueryDto) {
    const games = await this.prisma.motditGame.findMany({
      where: { ownerId, lang, wordLength },
      orderBy: { playedAt: 'asc' },
      select: {
        result: true,
        guesses: true,
        durationSeconds: true,
        score: true,
      },
    });
    return {
      filter: { lang: lang ?? null, wordLength: wordLength ?? null },
      ...computeStats(games),
      computedAt: new Date(),
    };
  }

  async findGames(ownerId: string, query: FindMotditGamesQueryDto) {
    const { lang, wordLength } = query;
    const filters = {
      ...(lang && { lang }),
      ...(wordLength && { wordLength }),
    };
    const result = await paginate(this.prisma.motditGame, query, {
      where: { ownerId, ...filters },
      metaFilters: filters,
    });
    return {
      ...result,
      data: result.data.map(
        ({ ownerId: _ownerId, receivedAt: _receivedAt, ...game }) => game,
      ),
    };
  }

  async resetData(ownerId: string) {
    // player_resets makes the other devices start over at their next sync
    const resetAt = new Date();
    await this.prisma.$transaction([
      this.prisma.motditGame.deleteMany({ where: { ownerId } }),
      this.prisma.motditWordCycle.deleteMany({ where: { ownerId } }),
      this.prisma.motditPlayerReset.upsert({
        where: { ownerId },
        create: { ownerId, resetAt },
        update: { resetAt },
      }),
    ]);
    return { message: 'Game data deleted', code: Codes.MOTDIT_DATA_DELETED };
  }

  async removeAllOfOwner(ownerId: string) {
    await this.prisma.$transaction([
      this.prisma.motditGame.deleteMany({ where: { ownerId } }),
      this.prisma.motditWordCycle.deleteMany({ where: { ownerId } }),
      this.prisma.motditPlayerReset.deleteMany({ where: { ownerId } }),
    ]);
  }
}
