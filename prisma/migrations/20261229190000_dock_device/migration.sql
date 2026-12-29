-- Each device that fetches debug commands has a name; a command goes to exactly one (owner, 2026-12-29). See lib/dock/devices.ts.
CREATE TABLE "mappal_dock_device" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "build" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "mappal_dock_device_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "mappal_dock_device_name_key" ON "mappal_dock_device"("name");

-- Hard rule: RLS on, no policies. The public Supabase API cannot read it; the server role bypasses RLS.
ALTER TABLE "mappal_dock_device" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "mappal_dock_debug" ADD COLUMN "target" TEXT NOT NULL DEFAULT 'car';
