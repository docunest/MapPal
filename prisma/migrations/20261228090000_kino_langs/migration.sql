-- Languages a title has on filmai.in (a series: its first episode), as read by the phone; and when.
ALTER TABLE "kino_title" ADD COLUMN "langs" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "kino_title" ADD COLUMN "langs_at" TIMESTAMP(3);
