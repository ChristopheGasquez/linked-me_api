-- An event spans one or more ISO days (series): day -> days
ALTER TABLE "planning"."events" ADD COLUMN "days" SMALLINT[];

UPDATE "planning"."events" SET "days" = ARRAY["day"];

ALTER TABLE "planning"."events" DROP COLUMN "day";

-- Prisma maps scalar lists to nullable columns: non-null is enforced here
ALTER TABLE "planning"."events" ADD CONSTRAINT "events_days_check"
  CHECK ("days" IS NOT NULL AND cardinality("days") BETWEEN 1 AND 7);
