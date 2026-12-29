-- Hike: remote control of the Z1's hike app from a Claude session (agent tool hike_remote).
CREATE TABLE "hike_command" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "args" JSONB NOT NULL DEFAULT '{}',
    "sent_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "taken_at" TIMESTAMP(3),
    "done_at" TIMESTAMP(3),
    "ok" BOOLEAN,
    "text" TEXT,
    "jpeg" BYTEA,
    CONSTRAINT "hike_command_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "hike_command_taken_at_created_at_idx" ON "hike_command"("taken_at", "created_at");

ALTER TABLE "hike_command" ENABLE ROW LEVEL SECURITY;
