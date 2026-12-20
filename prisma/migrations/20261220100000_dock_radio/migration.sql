-- Car home's radio taste per device (favourites, blocked stations/kinds, learned scores), synced by
-- the head unit so it survives a reinstall. Last write wins by the device's own updatedAt.
CREATE TABLE "mappal_dock_radio" (
    "device" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "mappal_dock_radio_pkey" PRIMARY KEY ("device")
);

-- Hard rule: RLS on, no policies. The public Supabase API cannot read it; the server role bypasses RLS.
ALTER TABLE "mappal_dock_radio" ENABLE ROW LEVEL SECURITY;
