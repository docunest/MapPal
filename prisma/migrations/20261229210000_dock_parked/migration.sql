-- The car's last state when it was switched off (owner, 2026-12-29): one row per car, overwritten. See app/api/dock/parked.
CREATE TABLE "mappal_dock_parked" (
    "device" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "accuracyM" DOUBLE PRECISION,
    "state" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "mappal_dock_parked_pkey" PRIMARY KEY ("device")
);

-- Hard rule: RLS on, no policies. The public Supabase API cannot read it; the server role bypasses RLS.
ALTER TABLE "mappal_dock_parked" ENABLE ROW LEVEL SECURITY;
