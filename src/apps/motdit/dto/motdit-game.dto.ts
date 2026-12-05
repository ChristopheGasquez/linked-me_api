import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import {
  MotditGameResult,
  MotditLang,
} from '../../../../generated/prisma/enums.js';
import { MotditConstants as C } from '../motdit.constants.js';

export class MotditGameDto {
  @ApiProperty({
    format: 'uuid',
    example: '0b6f1c9e-2f4a-4c1e-9a77-3d2b8e5f1a20',
    description:
      'Created by the device when the game starts (any UUID version)',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID('all')
  id: string;

  @ApiProperty({ enum: MotditLang, enumName: 'MotditLang' })
  @IsEnum(MotditLang)
  lang: MotditLang;

  @ApiProperty({ minimum: C.WORD_LENGTH_MIN, maximum: C.WORD_LENGTH_MAX })
  @IsInt()
  @Min(C.WORD_LENGTH_MIN)
  @Max(C.WORD_LENGTH_MAX)
  wordLength: number;

  @ApiProperty({
    example: 'JARDIN',
    description: 'Letters A-Z, wordLength long',
  })
  @IsString()
  word: string;

  @ApiProperty({ enum: MotditGameResult, enumName: 'MotditGameResult' })
  @IsEnum(MotditGameResult)
  result: MotditGameResult;

  @ApiProperty({
    type: [String],
    example: ['JUPONS', 'JAMAIS', 'JARDIN'],
    description: `Validated guesses in order, 1 to ${C.MAX_TRIES}`,
  })
  @IsArray()
  @IsString({ each: true })
  guesses: string[];

  @ApiProperty()
  @IsBoolean()
  firstLetterGiven: boolean;

  @ApiProperty({ minimum: 0, maximum: C.DURATION_SECONDS_MAX, example: 72 })
  @IsInt()
  @Min(0)
  @Max(C.DURATION_SECONDS_MAX)
  durationSeconds: number;

  @ApiProperty({
    example: 978,
    description: 'Ignored on upload: the server computes and stores its own',
  })
  @IsOptional()
  @IsInt()
  score: number;

  @ApiProperty({ example: C.SCORE_VERSION })
  @IsInt()
  scoreVersion: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  fromGuest: boolean = false;

  @ApiProperty({ type: String, format: 'date-time' })
  @Type(() => Date)
  @IsDate()
  playedAt: Date;
}

export class SaveMotditGamesDto {
  @ApiProperty({
    type: [MotditGameDto],
    minItems: 1,
    maxItems: C.GAMES_PER_REQUEST_MAX,
    description:
      'Each game is validated on its own: an invalid game lands in rejected, it does not fail the request',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(C.GAMES_PER_REQUEST_MAX)
  @IsObject({ each: true })
  games: object[];
}

class RejectedMotditGameDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null when the game has no readable id',
  })
  id: string | null;

  @ApiProperty({ example: 'motdit.game.inconsistent_result' })
  code: string;

  @ApiPropertyOptional({ type: Object })
  params?: object;
}

export class SaveMotditGamesResponseDto {
  @ApiProperty({ type: [String], description: 'Stored games' })
  accepted: string[];

  @ApiProperty({
    type: [String],
    description:
      'Games already stored for this player, or repeated in the request',
  })
  duplicates: string[];

  @ApiProperty({
    type: [RejectedMotditGameDto],
    description: 'Invalid games, never to be sent again',
  })
  rejected: RejectedMotditGameDto[];
}

export class MotditGameResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: MotditLang, enumName: 'MotditLang' })
  lang: MotditLang;

  @ApiProperty()
  wordLength: number;

  @ApiProperty()
  word: string;

  @ApiProperty({ enum: MotditGameResult, enumName: 'MotditGameResult' })
  result: MotditGameResult;

  @ApiProperty({ type: [String] })
  guesses: string[];

  @ApiProperty()
  firstLetterGiven: boolean;

  @ApiProperty()
  durationSeconds: number;

  @ApiProperty({ description: 'Computed by the server' })
  score: number;

  @ApiProperty()
  scoreVersion: number;

  @ApiProperty()
  fromGuest: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  playedAt: Date;
}
