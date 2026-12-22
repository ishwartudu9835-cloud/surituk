import { pgTable, text, serial, integer, timestamp, date, primaryKey, uniqueIndex } from "drizzle-orm/pg-core";

/** One counted read: a viewer + chapter + day. Stops double counting even after a server restart. */
export const viewMarksTable = pgTable("view_marks", {
  day: date("day").notNull(),
  viewer: text("viewer").notNull(),
  chapterId: integer("chapter_id").notNull(),
}, t => [primaryKey({ columns: [t.day, t.viewer, t.chapterId] })]);

/** A month's ad-revenue split, frozen when the admin creates it. Amounts in paise. */
export const earningStatementsTable = pgTable("earning_statements", {
  id: serial("id").primaryKey(),
  month: text("month").notNull(), // YYYY-MM
  revenuePaise: integer("revenue_paise").notNull(),
  creatorPct: integer("creator_pct").notNull(),
  totalViews: integer("total_views").notNull(),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [uniqueIndex("earning_statements_month_idx").on(t.month)]);

/** Each creator's line in a statement: their counted reads and amount, and whether it was paid. */
export const earningLinesTable = pgTable("earning_lines", {
  id: serial("id").primaryKey(),
  statementId: integer("statement_id").notNull(),
  creatorId: integer("creator_id").notNull(),
  creatorName: text("creator_name").notNull(),
  ownerUserId: integer("owner_user_id"),
  views: integer("views").notNull(),
  amountPaise: integer("amount_paise").notNull(),
  status: text("status").notNull().default("unpaid"), // unpaid | paid
  paidRef: text("paid_ref"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
});
