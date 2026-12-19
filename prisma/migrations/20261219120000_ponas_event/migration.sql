-- Ponas kid tablet (domains/ponas): learning log and the parent's learning plan.
CREATE TABLE "ponas_event" (
    "id" TEXT NOT NULL,
    "sid" TEXT NOT NULL,
    "device" TEXT NOT NULL,
    "app" TEXT NOT NULL,
    "game" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "client_at" TIMESTAMP(3),
    "data" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ponas_event_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ponas_event_created_at_idx" ON "ponas_event"("created_at");
CREATE INDEX "ponas_event_game_created_at_idx" ON "ponas_event"("game", "created_at");

CREATE TABLE "ponas_plan" (
    "id" TEXT NOT NULL,
    "plan" JSONB NOT NULL,
    "updated_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ponas_plan_pkey" PRIMARY KEY ("id")
);

-- Hard rule: RLS on, no policies. The public Supabase API cannot read them; the server role bypasses RLS.
ALTER TABLE "ponas_event" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ponas_plan" ENABLE ROW LEVEL SECURITY;
