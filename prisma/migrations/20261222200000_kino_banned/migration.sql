-- Titles the owner never wants suggested again. A banned row is always "removed" too, so older clients just don't see it.
ALTER TABLE "kino_bookmark" ADD COLUMN "banned" BOOLEAN NOT NULL DEFAULT false;
