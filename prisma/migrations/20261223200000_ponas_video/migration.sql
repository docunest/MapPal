-- Ponas kid tablet: curated YouTube (domains/ponas, video*). Theme (tab) → series → video.
CREATE TABLE "ponas_video_theme" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "emoji" TEXT NOT NULL DEFAULT '📺',
    "color" TEXT NOT NULL DEFAULT '#8D6E63',
    "position" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ponas_video_theme_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ponas_video_series" (
    "id" TEXT NOT NULL,
    "theme_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "cover" TEXT,
    "playlist_id" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ponas_video_series_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ponas_video_series_theme_id_fkey" FOREIGN KEY ("theme_id") REFERENCES "ponas_video_theme"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ponas_video_series_theme_id_idx" ON "ponas_video_series"("theme_id");

CREATE TABLE "ponas_video" (
    "id" TEXT NOT NULL,
    "series_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "channel" TEXT,
    "channel_id" TEXT,
    "thumb" TEXT NOT NULL,
    "seconds" INTEGER,
    "embeddable" BOOLEAN NOT NULL DEFAULT true,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "sent_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ponas_video_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ponas_video_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "ponas_video_series"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ponas_video_series_id_idx" ON "ponas_video"("series_id");

CREATE TABLE "ponas_video_config" (
    "id" TEXT NOT NULL,
    "session_min" INTEGER NOT NULL DEFAULT 25,
    "day_min" INTEGER NOT NULL DEFAULT 60,
    "break_min" INTEGER NOT NULL DEFAULT 30,
    CONSTRAINT "ponas_video_config_pkey" PRIMARY KEY ("id")
);

INSERT INTO "ponas_video_theme" ("id", "title", "emoji", "color", "position") VALUES
    ('filmukai', 'Filmukai', '🎬', '#E53935', 10),
    ('muzika', 'Muzika', '🎵', '#8E24AA', 20),
    ('pamokeles', 'Pamokėlės', '🎓', '#1E88E5', 30)
ON CONFLICT ("id") DO NOTHING;
INSERT INTO "ponas_video_config" ("id") VALUES ('family') ON CONFLICT ("id") DO NOTHING;

-- Hard rule: RLS on, no policies.
ALTER TABLE "ponas_video_theme" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ponas_video_series" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ponas_video" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ponas_video_config" ENABLE ROW LEVEL SECURITY;
