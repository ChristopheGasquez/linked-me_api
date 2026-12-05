-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "motdit";

-- CreateEnum
CREATE TYPE "motdit"."MotditLang" AS ENUM ('fr', 'en');

-- CreateEnum
CREATE TYPE "motdit"."MotditGameResult" AS ENUM ('won', 'lost', 'abandoned');

-- CreateTable
CREATE TABLE "motdit"."games" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "lang" "motdit"."MotditLang" NOT NULL,
    "wordLength" SMALLINT NOT NULL,
    "word" VARCHAR(8) NOT NULL,
    "result" "motdit"."MotditGameResult" NOT NULL,
    "guesses" VARCHAR(8)[],
    "firstLetterGiven" BOOLEAN NOT NULL,
    "durationSeconds" INTEGER NOT NULL,
    "score" INTEGER NOT NULL,
    "scoreVersion" SMALLINT NOT NULL,
    "fromGuest" BOOLEAN NOT NULL DEFAULT false,
    "playedAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "games_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "motdit"."word_cycles" (
    "ownerId" UUID NOT NULL,
    "lang" "motdit"."MotditLang" NOT NULL,
    "wordLength" SMALLINT NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "word_cycles_pkey" PRIMARY KEY ("ownerId","lang","wordLength")
);

-- CreateTable
CREATE TABLE "motdit"."player_resets" (
    "ownerId" UUID NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_resets_pkey" PRIMARY KEY ("ownerId")
);

-- CreateIndex
CREATE INDEX "games_ownerId_lang_wordLength_playedAt_idx" ON "motdit"."games"("ownerId", "lang", "wordLength", "playedAt");

-- CreateIndex
CREATE INDEX "games_ownerId_receivedAt_idx" ON "motdit"."games"("ownerId", "receivedAt");
