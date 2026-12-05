import { ApiPropertyOptional, IntersectionType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { MotditLang } from '../../../../generated/prisma/enums.js';
import { PaginationQueryDto } from '../../../common/pagination/index.js';
import { MotditConstants as C } from '../motdit.constants.js';

export class MotditFilterQueryDto {
  @ApiPropertyOptional({
    enum: MotditLang,
    enumName: 'MotditLang',
    description: 'All languages when omitted',
  })
  @IsOptional()
  @IsEnum(MotditLang)
  lang?: MotditLang;

  @ApiPropertyOptional({
    minimum: C.WORD_LENGTH_MIN,
    maximum: C.WORD_LENGTH_MAX,
    description: 'All lengths when omitted',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(C.WORD_LENGTH_MIN)
  @Max(C.WORD_LENGTH_MAX)
  wordLength?: number;
}

export class FindMotditGamesQueryDto extends IntersectionType(
  PaginationQueryDto,
  MotditFilterQueryDto,
) {
  @ApiPropertyOptional({ enum: ['playedAt'], default: 'playedAt' })
  @IsOptional()
  @IsString()
  @IsIn(['playedAt'])
  sortBy: string = 'playedAt';
}
