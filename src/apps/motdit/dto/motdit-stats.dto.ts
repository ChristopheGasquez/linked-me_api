import { ApiProperty } from '@nestjs/swagger';
import { MotditLang } from '../../../../generated/prisma/enums.js';

export class MotditStatsFilterDto {
  @ApiProperty({ enum: MotditLang, enumName: 'MotditLang', nullable: true })
  lang: MotditLang | null;

  @ApiProperty({ type: Number, nullable: true })
  wordLength: number | null;
}

export class MotditDistributionDto {
  @ApiProperty({
    type: [Number],
    description: 'Wins in 1 to 6 tries (index 0 = 1 try)',
  })
  tries: number[];

  @ApiProperty()
  lost: number;

  @ApiProperty()
  abandoned: number;
}

export class MotditStatsResponseDto {
  @ApiProperty({ type: MotditStatsFilterDto })
  filter: MotditStatsFilterDto;

  @ApiProperty()
  played: number;

  @ApiProperty()
  won: number;

  @ApiProperty({ description: '0 to 1, rounded to 2 decimals' })
  winRate: number;

  @ApiProperty()
  currentStreak: number;

  @ApiProperty()
  bestStreak: number;

  @ApiProperty({ type: MotditDistributionDto })
  distribution: MotditDistributionDto;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Won games only; null without any win',
  })
  averageTimeSeconds: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Won games only; null without any win',
  })
  bestTimeSeconds: number | null;

  @ApiProperty()
  totalScore: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'null without any game',
  })
  bestScore: number | null;

  @ApiProperty({ type: String, format: 'date-time' })
  computedAt: Date;
}
