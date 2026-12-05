import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDate, IsEnum, IsInt, Max, Min } from 'class-validator';
import { MotditLang } from '../../../../generated/prisma/enums.js';
import { MotditConstants as C } from '../motdit.constants.js';

export class MotditCycleParamsDto {
  @ApiProperty({ enum: MotditLang, enumName: 'MotditLang' })
  @IsEnum(MotditLang)
  lang: MotditLang;

  @ApiProperty({ minimum: C.WORD_LENGTH_MIN, maximum: C.WORD_LENGTH_MAX })
  @Type(() => Number)
  @IsInt()
  @Min(C.WORD_LENGTH_MIN)
  @Max(C.WORD_LENGTH_MAX)
  wordLength: number;
}

export class SaveMotditCycleDto {
  @ApiProperty({
    type: String,
    format: 'date-time',
    description:
      'When the word list of this language and length was reset on the device',
  })
  @Type(() => Date)
  @IsDate()
  resetAt: Date;
}

export class MotditCycleResponseDto {
  @ApiProperty({ enum: MotditLang, enumName: 'MotditLang' })
  lang: MotditLang;

  @ApiProperty()
  wordLength: number;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Latest reset date: an older one never moves the cycle back',
  })
  resetAt: Date;
}
