import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Trim } from '../../../common/validators/transforms.js';
import { ApiIdProperty } from '../../../common/swagger/api-id-property.decorator.js';
import { PlanningConstants as C } from '../planning.constants.js';

// Optional free text: trimmed, blank stored as null
const TrimToNull = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || null : value,
  );

// PATCH: the field may be omitted, but never set to null
const IsOptionalNotNull = () =>
  ValidateIf((_: object, value: unknown) => value !== undefined);

// Days are stored and returned in ISO order
const IsEventDays = () =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      Array.isArray(value)
        ? [...(value as number[])].sort((a, b) => a - b)
        : value,
    ),
    IsArray(),
    ArrayMinSize(1),
    ArrayMaxSize(C.DAY_MAX),
    ArrayUnique(),
    IsInt({ each: true }),
    Min(C.DAY_MIN, { each: true }),
    Max(C.DAY_MAX, { each: true }),
  );

const daysSchema = {
  type: 'array',
  items: { type: 'integer', minimum: C.DAY_MIN, maximum: C.DAY_MAX },
  minItems: 1,
  maxItems: C.DAY_MAX,
  uniqueItems: true,
  example: [1, 2, 3, 4, 5],
} as const;

class PlanningEventFieldsDto {
  @ApiProperty({
    ...daysSchema,
    description:
      'ISO days (1 = Monday ... 7 = Sunday), each one of the planning days; several days form a series. Returned sorted',
  })
  @IsEventDays()
  days: number[];

  @ApiProperty({
    example: 510,
    minimum: 0,
    maximum: C.MINUTES_PER_DAY - 1,
    description: 'Minutes since midnight, within the planning range',
  })
  @IsInt()
  @Min(0)
  @Max(C.MINUTES_PER_DAY - 1)
  startMinute: number;

  @ApiProperty({
    example: 990,
    minimum: 1,
    maximum: C.MINUTES_PER_DAY,
    description:
      'Minutes since midnight, after startMinute, within the planning range',
  })
  @IsInt()
  @Min(1)
  @Max(C.MINUTES_PER_DAY)
  endMinute: number;

  @ApiProperty({ example: 'École', maxLength: C.EVENT_TITLE_MAX_LENGTH })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(C.EVENT_TITLE_MAX_LENGTH)
  title: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Gymnase',
    maxLength: C.EVENT_LOCATION_MAX_LENGTH,
  })
  @TrimToNull()
  @IsOptional()
  @IsString()
  @MaxLength(C.EVENT_LOCATION_MAX_LENGTH)
  location?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Prévoir le kimono',
    maxLength: C.EVENT_DESCRIPTION_MAX_LENGTH,
  })
  @TrimToNull()
  @IsOptional()
  @IsString()
  @MaxLength(C.EVENT_DESCRIPTION_MAX_LENGTH)
  description?: string | null;
}

export class CreatePlanningEventDto extends PlanningEventFieldsDto {
  @ApiIdProperty({
    required: false,
    nullable: true,
    description:
      'Category of the same planning; null or omitted = "Non défini"',
  })
  @IsOptional()
  @IsUUID('7')
  categoryId?: string | null;
}

// Event sent with POST /plannings: its category is referenced by its index
// in the categories of the same request (ids do not exist yet)
export class InitialPlanningEventDto extends PlanningEventFieldsDto {
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 0,
    minimum: 0,
    maximum: C.MAX_CATEGORIES_PER_PLANNING - 1,
    description:
      'Index in the categories array of the request; null or omitted = "Non défini"',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(C.MAX_CATEGORIES_PER_PLANNING - 1)
  categoryIndex?: number | null;
}

export class UpdatePlanningEventDto {
  @ApiPropertyOptional({
    ...daysSchema,
    description: 'Replaces the whole list of days',
  })
  @IsOptionalNotNull()
  @IsEventDays()
  days?: number[];

  @ApiPropertyOptional({ minimum: 0, maximum: C.MINUTES_PER_DAY - 1 })
  @IsOptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(C.MINUTES_PER_DAY - 1)
  startMinute?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: C.MINUTES_PER_DAY })
  @IsOptionalNotNull()
  @IsInt()
  @Min(1)
  @Max(C.MINUTES_PER_DAY)
  endMinute?: number;

  @ApiPropertyOptional({ maxLength: C.EVENT_TITLE_MAX_LENGTH })
  @Trim()
  @IsOptionalNotNull()
  @IsString()
  @IsNotEmpty()
  @MaxLength(C.EVENT_TITLE_MAX_LENGTH)
  title?: string;

  @ApiIdProperty({
    required: false,
    nullable: true,
    description: 'null = "Non défini"',
  })
  @IsOptional()
  @IsUUID('7')
  categoryId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: C.EVENT_LOCATION_MAX_LENGTH,
  })
  @TrimToNull()
  @IsOptional()
  @IsString()
  @MaxLength(C.EVENT_LOCATION_MAX_LENGTH)
  location?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: C.EVENT_DESCRIPTION_MAX_LENGTH,
  })
  @TrimToNull()
  @IsOptional()
  @IsString()
  @MaxLength(C.EVENT_DESCRIPTION_MAX_LENGTH)
  description?: string | null;
}

export class DetachPlanningEventDto {
  @ApiProperty({
    example: 3,
    minimum: C.DAY_MIN,
    maximum: C.DAY_MAX,
    description: 'Day leaving the series; must be one of its days',
  })
  @IsInt()
  @Min(C.DAY_MIN)
  @Max(C.DAY_MAX)
  day: number;

  @ApiProperty({
    type: () => CreatePlanningEventDto,
    description:
      'Event created in place of the day (usually a single day, not necessarily the same one)',
  })
  @IsObject()
  @ValidateNested()
  @Type(() => CreatePlanningEventDto)
  event: CreatePlanningEventDto;
}

export class PlanningEventResponseDto {
  @ApiIdProperty() id: string;
  @ApiProperty({ type: [Number], example: [1, 2, 3, 4, 5] }) days: number[];
  @ApiProperty({ example: 510 }) startMinute: number;
  @ApiProperty({ example: 990 }) endMinute: number;
  @ApiProperty({ example: 'École' }) title: string;
  @ApiIdProperty({ nullable: true, type: String }) categoryId: string | null;
  @ApiProperty({ nullable: true, type: String, example: 'Gymnase' })
  location: string | null;
  @ApiProperty({ nullable: true, type: String, example: null })
  description: string | null;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class DetachPlanningEventResponseDto {
  @ApiProperty({
    type: () => PlanningEventResponseDto,
    description: 'Series without the detached day',
  })
  series: PlanningEventResponseDto;

  @ApiProperty({ type: () => PlanningEventResponseDto })
  event: PlanningEventResponseDto;
}
