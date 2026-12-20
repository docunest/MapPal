-- Remote debugging of the head unit: queued root shell commands and their output (lib/dock/debug.ts).
CREATE TABLE "mappal_dock_debug" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "by" TEXT NOT NULL,
    "cmd" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "takenAt" TIMESTAMP(3),
    "doneAt" TIMESTAMP(3),
    "ok" BOOLEAN,
    "output" TEXT,
    "image" TEXT,
    "device" TEXT,
    CONSTRAINT "mappal_dock_debug_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "mappal_dock_debug_status_createdAt_idx" ON "mappal_dock_debug"("status", "createdAt");

-- Hard rule: RLS on, no policies. The public Supabase API cannot read it; the server role bypasses RLS.
ALTER TABLE "mappal_dock_debug" ENABLE ROW LEVEL SECURITY;
