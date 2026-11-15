import { pgTable, text, serial, integer, boolean, timestamp, real, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { mangaTable } from "./manga";

export const chaptersTable = pgTable("chapters", {
  id: serial("id").primaryKey(),
  mangaId: integer("manga_id").notNull().references(() => mangaTable.id),
  chapterNumber: real("chapter_number").notNull(),
  title: text("title").notNull(),
  pages: text("pages").array().default([]),
  views: integer("views").notNull().default(0),
  isScheduled: boolean("is_scheduled").notNull().default(false),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  /** Held for admin review: hidden from readers until approved (new creator's first chapters, or copyright flags). */
  needsReview: boolean("needs_review").notNull().default(false),
  /** Why the copyright scan held it: [{ kind, detail, links? }] */
  copyrightFlags: jsonb("copyright_flags").$type<{ kind: string; detail: string; links?: string[] }[]>(),
  /** Proof of authorship: who uploaded it, and when the pages last changed. createdAt is the first upload time. */
  uploadedBy: integer("uploaded_by"),
  pagesUpdatedAt: timestamp("pages_updated_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertChapterSchema = createInsertSchema(chaptersTable).omit({ id: true, createdAt: true });
export type InsertChapter = z.infer<typeof insertChapterSchema>;
export type Chapter = typeof chaptersTable.$inferSelect;
