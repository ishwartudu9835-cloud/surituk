import { pgTable, text, serial, integer, bigint, timestamp, index } from "drizzle-orm/pg-core";

/** A 64-bit picture fingerprint (dHash) of every uploaded chapter page and cover. Same picture → nearly the same number. */
export const pageFingerprintsTable = pgTable("page_fingerprints", {
  id: serial("id").primaryKey(),
  url: text("url").notNull().unique(),
  hash: bigint("hash", { mode: "bigint" }).notNull(),
  uploadedBy: integer("uploaded_by"),
  creatorId: integer("creator_id"),
  originalName: text("original_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("page_fp_creator_idx").on(t.creatorId)]);

/** Fingerprints of pages removed for copyright. Re-uploading them (under any name) is refused. */
export const bannedFingerprintsTable = pgTable("banned_fingerprints", {
  id: serial("id").primaryKey(),
  hash: bigint("hash", { mode: "bigint" }).notNull(),
  sourceTitle: text("source_title"),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
