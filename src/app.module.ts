import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { CustomThrottlerGuard } from './common/guards/throttler.guard.js';
import { OriginGuard } from './common/origins/origin.guard.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './core/prisma/prisma.module.js';
import { AuthModule } from './core/auth/auth.module.js';
import { ProfilesModule } from './core/profiles/profiles.module.js';
import { AdminModule } from './core/admin/admin.module.js';
import { MailModule } from './core/mail/mail.module.js';
import { TasksModule } from './core/tasks/tasks.module.js';
import { AuditModule } from './core/audit/audit.module.js';
import { TurnstileModule } from './core/turnstile/turnstile.module.js';
import { PlanningModule } from './apps/planning/planning.module.js';
import { MotditModule } from './apps/motdit/motdit.module.js';
import { THROTTLE } from './common/constants.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    EventEmitterModule.forRoot(),
    ThrottlerModule.forRoot([{ name: 'global', ...THROTTLE.GLOBAL }]),
    PrismaModule,
    MailModule,
    AuthModule,
    ProfilesModule,
    AdminModule,
    TasksModule,
    AuditModule,
    TurnstileModule,
    PlanningModule,
    MotditModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: CustomThrottlerGuard },
    { provide: APP_GUARD, useClass: OriginGuard },
  ],
})
export class AppModule {}
