-- CreateTable
CREATE TABLE "mappal_camper_live" (
    "id" TEXT NOT NULL,
    "answer" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mappal_camper_live_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mappal_camper_push_sub" (
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "by" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mappal_camper_push_sub_pkey" PRIMARY KEY ("endpoint")
);

-- CreateTable
CREATE TABLE "mappal_camper_setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mappal_camper_setting_pkey" PRIMARY KEY ("key")
);

-- Hard rule: RLS on, no policies.
ALTER TABLE "mappal_camper_live" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mappal_camper_push_sub" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mappal_camper_setting" ENABLE ROW LEVEL SECURITY;
