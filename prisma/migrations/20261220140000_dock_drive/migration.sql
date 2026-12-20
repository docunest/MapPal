-- Car home's drive history per device and day (or imported trip), as encoded polylines (lib/dock/drives.ts).
CREATE TABLE "mappal_dock_drive" (
    "device" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "poly" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "mappal_dock_drive_pkey" PRIMARY KEY ("device","day")
);

-- Hard rule: RLS on, no policies. The public Supabase API cannot read it; the server role bypasses RLS.
ALTER TABLE "mappal_dock_drive" ENABLE ROW LEVEL SECURITY;
