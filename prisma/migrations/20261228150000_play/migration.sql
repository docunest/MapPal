-- Play (domains/play): device discovery and the WebRTC handshake mailbox for the family game console.
CREATE TABLE "play_device" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "room" TEXT,
    "power" TEXT NOT NULL,
    "info" JSONB NOT NULL,
    "last_seen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "play_device_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "play_device_last_seen_idx" ON "play_device"("last_seen");

CREATE TABLE "play_signal" (
    "id" SERIAL NOT NULL,
    "from_id" TEXT NOT NULL,
    "to_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "play_signal_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "play_signal_to_id_id_idx" ON "play_signal"("to_id", "id");

-- Hard rule: RLS on, no policies. The public Supabase API cannot read them; the server role bypasses RLS.
ALTER TABLE "play_device" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "play_signal" ENABLE ROW LEVEL SECURITY;
