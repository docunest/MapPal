-- Hike (domains/hike): the kid's Z1 on a walk and the family's phones: tracks, finds, photos.
CREATE TABLE "hike_person" (
    "who" TEXT NOT NULL,
    "seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "t" BIGINT,
    "lon" DOUBLE PRECISION,
    "lat" DOUBLE PRECISION,
    "acc" DOUBLE PRECISION,
    "state" JSONB NOT NULL DEFAULT '{}',
    CONSTRAINT "hike_person_pkey" PRIMARY KEY ("who")
);
CREATE TABLE "hike_point" (
    "who" TEXT NOT NULL,
    "t" BIGINT NOT NULL,
    "lon" DOUBLE PRECISION NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "alt" DOUBLE PRECISION,
    "acc" DOUBLE PRECISION,
    CONSTRAINT "hike_point_pkey" PRIMARY KEY ("who", "t")
);
CREATE TABLE "hike_find" (
    "who" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "t" BIGINT NOT NULL,
    "lon" DOUBLE PRECISION,
    "lat" DOUBLE PRECISION,
    "gone" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "hike_find_pkey" PRIMARY KEY ("who", "id")
);
CREATE TABLE "hike_photo" (
    "id" TEXT NOT NULL,
    "who" TEXT NOT NULL,
    "t" BIGINT NOT NULL,
    "lon" DOUBLE PRECISION,
    "lat" DOUBLE PRECISION,
    "kind" TEXT NOT NULL,
    "jpeg" BYTEA NOT NULL,
    CONSTRAINT "hike_photo_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "hike_link" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMP(3),
    CONSTRAINT "hike_link_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "hike_link_token_hash_key" ON "hike_link"("token_hash");

ALTER TABLE "hike_person" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "hike_point" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "hike_find" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "hike_photo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "hike_link" ENABLE ROW LEVEL SECURITY;
