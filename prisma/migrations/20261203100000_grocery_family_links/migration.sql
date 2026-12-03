-- Grocery family links: more than one /grocery?t=<token> link, each revocable.
CREATE TABLE "grocery_family_link" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "grocery_family_link_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "grocery_family_link_token_hash_key" ON "grocery_family_link"("token_hash");

-- docunest hard rules §5: RLS on, no policies.
ALTER TABLE "grocery_family_link" ENABLE ROW LEVEL SECURITY;
