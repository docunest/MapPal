-- File sizes per title: {"<file id>": megabytes}. Read from Xtream by a script on a home computer.
CREATE TABLE "kino_size" (
    "title_id" TEXT NOT NULL,
    "sizes" JSONB NOT NULL DEFAULT '{}',
    "checked_at" TIMESTAMP(3),
    "wanted_at" TIMESTAMP(3),
    CONSTRAINT "kino_size_pkey" PRIMARY KEY ("title_id")
);
ALTER TABLE "kino_size" ENABLE ROW LEVEL SECURITY;
