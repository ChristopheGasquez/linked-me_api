import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDate, IsOptional } from 'class-validator';
import { MotditLang } from '../../../../generated/prisma/enums.js';
import { MotditGameResponseDto } from './motdit-game.dto.js';
import { MotditCycleResponseDto } from './motdit-cycle.dto.js';

export class MotditSyncQueryDto {
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description: 'serverTime of the previous sync; omitted for a full state',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  since?: Date;
}

export class MotditPlayedDto {
  @ApiProperty({ enum: MotditLang, enumName: 'MotditLang' })
  lang: MotditLang;

  @ApiProperty()
  wordLength: number;

  @ApiProperty({
    type: [String],
    description: 'Words played since the last reset of this combination',
  })
  words: string[];
}

export class MotditSyncResponseDto {
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'To send back as since next time',
  })
  serverTime: Date;

  @ApiProperty({ description: 'true: replace all local data of the profile' })
  full: boolean;

  @ApiProperty({ type: [MotditGameResponseDto] })
  games: MotditGameResponseDto[];

  @ApiProperty({ type: [MotditCycleResponseDto] })
  cycles: MotditCycleResponseDto[];

  @ApiPropertyOptional({
    type: [MotditPlayedDto],
    description: 'Only when full is true',
  })
  played?: MotditPlayedDto[];
}
