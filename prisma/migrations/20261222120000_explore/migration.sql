-- Car home's Explore (owner, 2026-12-22): places an assistant found and checked (opening hours first), and what the
-- car last said about where it is, where it's going and which places nearby have no known hours.
CREATE TABLE "mappal_explore_place" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "country" TEXT NOT NULL,
    "hours" TEXT,
    "hoursAt" TIMESTAMP(3),
    "score" INTEGER,
    "gone" BOOLEAN NOT NULL DEFAULT false,
    "data" JSONB NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "mappal_explore_place_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "mappal_explore_place_lat_lng_idx" ON "mappal_explore_place"("lat", "lng");

CREATE TABLE "mappal_explore_state" (
    "device" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "mappal_explore_state_pkey" PRIMARY KEY ("device")
);

-- Hard rule: RLS on, no policies. The public Supabase API cannot read them; the server role bypasses RLS.
ALTER TABLE "mappal_explore_place" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mappal_explore_state" ENABLE ROW LEVEL SECURITY;
