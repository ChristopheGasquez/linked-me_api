import { Module } from '@nestjs/common';
import { MotditController } from './motdit.controller.js';
import { MotditService } from './motdit.service.js';
import { MotditUserDeletedListener } from './user-deleted.listener.js';

// Mot Dit app: depends on core only through the auth guards, the shared
// PrismaService and src/common, so it can become a separate service
@Module({
  controllers: [MotditController],
  providers: [MotditService, MotditUserDeletedListener],
})
export class MotditModule {}
