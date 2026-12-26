-- CreateTable
CREATE TABLE "mappal_camper_log" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "seq" BIGINT NOT NULL,
    "version" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "msg" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,

    CONSTRAINT "mappal_camper_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mappal_camper_log_seq_key" ON "mappal_camper_log"("seq");

-- CreateIndex
CREATE INDEX "mappal_camper_log_at_idx" ON "mappal_camper_log"("at");

-- Hard rule: RLS on, no policies.
ALTER TABLE "mappal_camper_log" ENABLE ROW LEVEL SECURITY;
