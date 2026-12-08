-- The price as a number, kept up to date by PostgreSQL, so prices can be sorted and filtered.
ALTER TABLE "Product" ADD COLUMN "priceAmount" DECIMAL(65,30) GENERATED ALWAYS AS ("price"::numeric) STORED;

INSERT INTO "Category" ("id", "name") VALUES (gen_random_uuid()::text, 'Other') ON CONFLICT ("name") DO NOTHING;
