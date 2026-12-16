-- Slice 3B: reading progress and personal notes.
-- Plain column adds (no table rebuild), safe to apply to a live database.
ALTER TABLE "Manga" ADD COLUMN "chaptersRead" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Manga" ADD COLUMN "notes" TEXT;
