-- Suggestions the owner swiped away in Review: not banned, but assistants don't suggest them again. Always "removed" too.
ALTER TABLE "kino_bookmark" ADD COLUMN "dropped" BOOLEAN NOT NULL DEFAULT false;
