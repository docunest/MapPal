-- Hike: the route a parent drew on a phone, for everybody's map (one row; pts NULL = the marked trail again).
CREATE TABLE "hike_route" (
    "id" TEXT NOT NULL,
    "sent_by" TEXT NOT NULL,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pts" JSONB,
    CONSTRAINT "hike_route_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "hike_route" ENABLE ROW LEVEL SECURITY;
