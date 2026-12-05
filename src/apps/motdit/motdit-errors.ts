import { BadRequestException } from '@nestjs/common';
import { MotditResponseCodes as Codes } from './motdit.response-codes.js';

const MESSAGES: Record<string, string> = {
  [Codes.MOTDIT_CYCLE_RESET_AT_IN_FUTURE]: 'Reset date is in the future',
};

export const motditBadRequest = (code: string, params?: object) =>
  new BadRequestException({
    message: MESSAGES[code],
    code,
    ...(params && { params }),
  });
