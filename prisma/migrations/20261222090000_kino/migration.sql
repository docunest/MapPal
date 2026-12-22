-- Kino (domains/kino): the owner's film index, bookmarks and watch history.
CREATE TABLE "kino_title" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "original_name" TEXT,
    "search" TEXT NOT NULL,
    "year" INTEGER,
    "rating" DOUBLE PRECISION,
    "genres" TEXT NOT NULL DEFAULT '',
    "plot" TEXT NOT NULL DEFAULT '',
    "poster" TEXT NOT NULL DEFAULT '',
    "added" INTEGER,
    "position" INTEGER NOT NULL DEFAULT 0,
    "gone" BOOLEAN NOT NULL DEFAULT false,
    "seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "kino_title_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "kino_title_kind_added_idx" ON "kino_title"("kind", "added");

CREATE TABLE "kino_bookmark" (
    "title_id" TEXT NOT NULL,
    "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "note" TEXT NOT NULL DEFAULT '',
    "added_by" TEXT NOT NULL DEFAULT 'me',
    "removed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "kino_bookmark_pkey" PRIMARY KEY ("title_id")
);

-- One row per film or episode: where you stopped and which version you used.
CREATE TABLE "kino_watch" (
    "key" TEXT NOT NULL,
    "title_id" TEXT NOT NULL,
    "season" INTEGER,
    "episode" INTEGER,
    "pos" INTEGER NOT NULL DEFAULT 0,
    "dur" INTEGER NOT NULL DEFAULT 0,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "removed" BOOLEAN NOT NULL DEFAULT false,
    "lang" TEXT,
    "voice" TEXT,
    "quality" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "kino_watch_pkey" PRIMARY KEY ("key")
);
CREATE INDEX "kino_watch_updated_at_idx" ON "kino_watch"("updated_at");

CREATE TABLE "kino_setting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "kino_setting_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "kino_link" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    CONSTRAINT "kino_link_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "kino_link_token_hash_key" ON "kino_link"("token_hash");

-- docunest hard rules §5: RLS on, no policies.
ALTER TABLE "kino_title" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "kino_bookmark" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "kino_watch" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "kino_setting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "kino_link" ENABLE ROW LEVEL SECURITY;
