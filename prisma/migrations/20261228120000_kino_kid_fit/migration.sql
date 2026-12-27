-- How good a title is for the family's 6-year-old (1-5) and why: an assistant's judgement (AI), shown as such.
ALTER TABLE "kino_title" ADD COLUMN "kid_fit" INTEGER;
ALTER TABLE "kino_title" ADD COLUMN "kid_note" TEXT NOT NULL DEFAULT '';
