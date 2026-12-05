import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../core/auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../core/auth/guards/permissions.guard.js';
import { RequirePermissions } from '../../core/auth/decorators/permissions.decorator.js';
import { CurrentUser } from '../../core/auth/decorators/current-user.decorator.js';
import type { CachedUser } from '../../core/auth/cache/user-cache.service.js';
import {
  ApiAuthErrors,
  ApiOriginError,
  ApiThrottleError,
  ApiValidationError,
} from '../../common/swagger/api-common-responses.decorator.js';
import { ApiPaginatedResponse } from '../../common/pagination/index.js';
import { MotditPermissions } from './motdit.permissions.js';
import { MotditService } from './motdit.service.js';
import {
  MotditGameResponseDto,
  SaveMotditGamesDto,
  SaveMotditGamesResponseDto,
} from './dto/motdit-game.dto.js';
import {
  MotditCycleParamsDto,
  MotditCycleResponseDto,
  SaveMotditCycleDto,
} from './dto/motdit-cycle.dto.js';
import {
  MotditSyncQueryDto,
  MotditSyncResponseDto,
} from './dto/motdit-sync.dto.js';
import {
  FindMotditGamesQueryDto,
  MotditFilterQueryDto,
} from './dto/motdit-query.dto.js';
import { MotditStatsResponseDto } from './dto/motdit-stats.dto.js';
import { MotditDataDeletedResponseDto } from './dto/motdit-success.dto.js';

@ApiTags('Mot Dit')
@ApiAuthErrors()
@ApiThrottleError()
@ApiOriginError()
@ApiCookieAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions(MotditPermissions.REALM_MOTDIT)
@Controller('motdit')
export class MotditController {
  constructor(private motditService: MotditService) {}

  @ApiOperation({
    summary: 'Store finished games (idempotent)',
    description:
      'Each game is checked on its own and lands in accepted, duplicates or rejected; the client removes all three from its queue. The score is recomputed by the server. Rejection codes: motdit.game.invalid (params.fields), motdit.game.invalid_word, motdit.game.invalid_guess_count, motdit.game.inconsistent_result, motdit.game.first_letter_mismatch, motdit.game.played_at_in_future, motdit.game.unsupported_score_version, motdit.game.id_conflict',
  })
  @ApiResponse({ status: 200, type: SaveMotditGamesResponseDto })
  @ApiValidationError(
    'games is not an array of 1 to 200 objects — code: validation.failed',
  )
  @HttpCode(200)
  @Post('games')
  saveGames(@CurrentUser() user: CachedUser, @Body() dto: SaveMotditGamesDto) {
    return this.motditService.saveGames(user.id, dto.games);
  }

  @ApiOperation({
    summary: 'Record a reset of the word list of a language and length',
    description: 'Idempotent; keeps the latest reset date',
  })
  @ApiResponse({ status: 200, type: MotditCycleResponseDto })
  @ApiValidationError(
    'Validation failed (validation.failed), or reset date in the future (motdit.cycle.reset_at_in_future — params.toleranceSeconds)',
  )
  @Put('cycles/:lang/:wordLength')
  saveCycle(
    @CurrentUser() user: CachedUser,
    @Param() params: MotditCycleParamsDto,
    @Body() dto: SaveMotditCycleDto,
  ) {
    return this.motditService.saveCycle(user.id, params, dto.resetAt);
  }

  @ApiOperation({
    summary: 'Full state, then changes since the previous sync',
    description:
      'Without since: full state (latest 200 games by playedAt, all cycles, played words). With since: games and cycles received by the server since then. Full state again (full: true) if the player reset their data after since, or if more than 200 games arrived since then.',
  })
  @ApiResponse({ status: 200, type: MotditSyncResponseDto })
  @ApiValidationError('since is not a date — code: validation.failed')
  @Get('sync')
  sync(@CurrentUser() user: CachedUser, @Query() query: MotditSyncQueryDto) {
    return this.motditService.sync(user.id, query.since);
  }

  @ApiOperation({
    summary: 'Statistics of the player for a language and length',
    description:
      'lang and wordLength are optional: all languages or all lengths when omitted',
  })
  @ApiResponse({ status: 200, type: MotditStatsResponseDto })
  @ApiValidationError('Invalid lang or wordLength — code: validation.failed')
  @Get('stats')
  stats(@CurrentUser() user: CachedUser, @Query() query: MotditFilterQueryDto) {
    return this.motditService.stats(user.id, query);
  }

  @ApiOperation({
    summary: 'History of the player, paginated',
    description:
      'Sorted by playedAt only (desc by default); lang and wordLength filters are echoed in meta.filters',
  })
  @ApiPaginatedResponse(MotditGameResponseDto, 'Paginated games')
  @ApiValidationError('Invalid filter or pagination — code: validation.failed')
  @Get('games')
  findGames(
    @CurrentUser() user: CachedUser,
    @Query() query: FindMotditGamesQueryDto,
  ) {
    return this.motditService.findGames(user.id, query);
  }

  @ApiOperation({
    summary: 'Delete all game data of the player',
    description:
      'Deletes the games and cycles of the player; the other devices get a full state (full: true) at their next sync',
  })
  @ApiResponse({ status: 200, type: MotditDataDeletedResponseDto })
  @Delete('data')
  resetData(@CurrentUser() user: CachedUser) {
    return this.motditService.resetData(user.id);
  }
}
