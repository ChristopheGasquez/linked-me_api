import { ApiProperty } from '@nestjs/swagger';
import { MessageResponseDto } from '../../../common/dto/message-response.dto.js';

export class MotditDataDeletedResponseDto extends MessageResponseDto {
  @ApiProperty({ example: 'Game data deleted' })
  declare message: string;

  @ApiProperty({ example: 'motdit.data.deleted' })
  declare code: string;
}
