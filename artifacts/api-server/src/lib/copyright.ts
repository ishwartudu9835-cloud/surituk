import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { eq, inArray, sql } from "drizzle-orm";
import { db, pageFingerprintsTable, bannedFingerprintsTable, chaptersTable, mangaTable } from "@workspace/db";
import { config } from "./config";
import { getPublicObject } from "./storage";
import { blockedTitles } from "./piracy";
import { logger } from "./logger";

/**
 * Copyright Shield: checks every chapter at upload time. A chapter with any flag is held (hidden from readers)
 * until an admin approves it. Layers:
 *  1. Words: file names, chapter / series titles → publisher names, scanlation sites, "translation", "raw",
 *     famous titles (the blocked titles list).
 *  2. Picture fingerprints (dHash): every page is fingerprinted. Matching a page removed for copyright → refused.
 *     Matching a page another creator already published → held.
 *  3. Internet search (optional, GOOGLE_VISION_API_KEY): a few pages are looked up on the web (Google Vision
 *     Web Detection). Found on other websites → held, with the links for the admin.
 */

export type Flag = { kind: "words" | "known_title" | "banned_copy" | "duplicate" | "web_match" | "new_creator"; detail: string; links?: string[] };

/* ---------- 1. Words ---------- */

const PUBLISHERS = [
  "viz", "viz media", "shueisha", "kodansha", "shogakukan", "square enix", "kadokawa", "hakusensha", "akita shoten", "futabasha",
  "yen press", "seven seas", "dark horse", "tokyopop", "vertical", "j novel", "denpa", "naver", "webtoon", "line webtoon", "kakao", "kakaopage",
  "tapas", "lezhin", "toomics", "tappytoon", "bilibili comics", "tencent", "marvel", "dc comics", "image comics", "idw", "boom studios",
  "raj comics", "diamond comics", "manoj comics", "tinkle", "amar chitra katha", "manga plus", "mangaplus", "shonen jump", "weekly shonen",
  "young jump", "comic walker",
];
const PIRACY_SITES = [
  "mangadex", "mangakakalot", "manganato", "manganelo", "mangapark", "mangasee", "mangafire", "mangareader", "mangabuddy", "mangahere",
  "mangafox", "readm", "kissmanga", "asura", "asurascans", "reaper scans", "reaperscans", "flame scans", "flamescans", "toonily", "manhwatop",
  "webtoonscan", "comick", "batoto", "bato to", "readcomiconline", "getcomics", "nhentai", "mangaowl", "zinmanga", "manhuaplus",
];
const SCAN_WORDS = [
  "scan", "scans", "scanlation", "scanlations", "scanlated", "raws", "translation", "translated", "translator",
  "typeset", "typesetter", "typesetting", "official english", "fan translation",
];

const norm = (s: string) => ` ${s.normalize("NFKD").toLowerCase().replace(/\.(jpe?g|png|webp|gif|pdf)$/i, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
const hasWord = (text: string, w: string) => text.includes(` ${norm(w).trim()} `);

export async function wordFlags(texts: string[]): Promise<Flag[]> {
  const t = norm(texts.filter(Boolean).join(" | "));
  const flags: Flag[] = [];
  const pub = PUBLISHERS.filter(w => hasWord(t, w));
  if (pub.length) flags.push({ kind: "words", detail: `Publisher name in the file / title: ${pub.join(", ")}` });
  const site = PIRACY_SITES.filter(w => hasWord(t, w));
  if (site.length) flags.push({ kind: "words", detail: `Manga site name in the file / title: ${site.join(", ")}` });
  const scan = SCAN_WORDS.filter(w => hasWord(t, w));
  if (scan.length) flags.push({ kind: "words", detail: `Scanlation words in the file / title: ${scan.join(", ")}` });
  const known: string[] = [];
  for (const b of await blockedTitles()) { const n = norm(b).trim(); if (n && t.includes(` ${n} `)) known.push(b); }
  if (known.length) flags.push({ kind: "known_title", detail: `Name of a published work: ${known.join(", ")}` });
  return flags;
}

/* ---------- 2. Picture fingerprints ---------- */

/** dHash: 9×8 grey picture, each bit = "is this pixel brighter than the next one". Survives resizing and re-compression. */
export async function fingerprint(buf: Buffer): Promise<bigint | null> {
  try {
    const px = await sharp(buf, { failOn: "none" }).rotate().greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
    let h = 0n;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) h = (h << 1n) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1n : 0n);
    return BigInt.asIntN(64, h);
  } catch { return null; }
}

/** Plain pages (all white, all black) all look alike — never count them as matches. */
const isBlank = (h: bigint) => { const u = BigInt.asUintN(64, h); let n = 0; for (let v = u; v; v >>= 1n) n += Number(v & 1n); return n < 6 || n > 58; };

export async function saveFingerprint(url: string, buf: Buffer, who: { userId: number; creatorId: number | null }, originalName: string) {
  const hash = await fingerprint(buf);
  if (hash === null) return;
  await db.insert(pageFingerprintsTable).values({ url, hash, uploadedBy: who.userId, creatorId: who.creatorId, originalName: originalName.slice(0, 300) })
    .onConflictDoNothing();
}

const SAME_BANNED = 10;   // bits that may differ and still count as the same picture
const SAME_COPY = 6;

async function fingerprintFlags(urls: string[], creatorId: number): Promise<{ banned: Flag[]; flags: Flag[] }> {
  const mine = await db.select({ url: pageFingerprintsTable.url, hash: pageFingerprintsTable.hash }).from(pageFingerprintsTable).where(inArray(pageFingerprintsTable.url, urls));
  const hashes = mine.map(m => m.hash).filter(h => !isBlank(h));
  if (!hashes.length) return { banned: [], flags: [] };
  const list = sql.join(hashes.map(h => sql`${h.toString()}::bigint`), sql`, `);

  const banned = await db.execute<{ source_title: string | null; n: number }>(sql`
    SELECT b.source_title, count(DISTINCT h)::int AS n FROM banned_fingerprints b CROSS JOIN unnest(ARRAY[${list}]) AS h
    WHERE bit_count((b.hash # h)::bit(64)) <= ${SAME_BANNED} GROUP BY b.source_title`);
  const bannedRows = (banned as any).rows ?? banned;

  const dup = await db.execute<{ creator_id: number; n: number; url: string }>(sql`
    SELECT f.creator_id, count(DISTINCT h)::int AS n, min(f.url) AS url
    FROM page_fingerprints f CROSS JOIN unnest(ARRAY[${list}]) AS h
    WHERE f.creator_id IS NOT NULL AND f.creator_id <> ${creatorId} AND bit_count((f.hash # h)::bit(64)) <= ${SAME_COPY}
    GROUP BY f.creator_id`);
  const dupRows: { creator_id: number; n: number; url: string; title?: string }[] = (dup as any).rows ?? dup;
  for (const r of dupRows) {
    const t = await db.execute<{ title: string }>(sql`SELECT m.title FROM chapters c JOIN manga m ON m.id = c.manga_id WHERE ${r.url} = ANY(c.pages) LIMIT 1`);
    r.title = (((t as any).rows ?? t)[0])?.title;
  }

  return {
    banned: bannedRows.map((r: any) => ({ kind: "banned_copy" as const, detail: `${r.n} page(s) match content removed for copyright${r.source_title ? ` ("${r.source_title}")` : ""}` })),
    flags: dupRows.filter((r: any) => r.n >= Math.min(2, hashes.length)).map((r: any) => ({ kind: "duplicate" as const, detail: `${r.n} page(s) are the same as pages another creator uploaded${r.title ? ` ("${r.title}")` : ""}` })),
  };
}

/* ---------- 3. Internet search (Google Vision Web Detection) ---------- */

export const webSearchEnabled = () => !!process.env.GOOGLE_VISION_API_KEY;

async function readPage(url: string): Promise<Buffer | null> {
  const m = url.match(/\/api\/files\/(.+)$/) ?? (config.s3.publicBaseUrl && url.startsWith(config.s3.publicBaseUrl) ? [null, url.slice(config.s3.publicBaseUrl.length + 1)] : null);
  const key = m?.[1];
  if (!key) return null;
  const obj = await getPublicObject(key);
  if (obj) {
    const chunks: Buffer[] = [];
    for await (const c of obj.body as any) chunks.push(Buffer.from(c));
    return Buffer.concat(chunks);
  }
  try { return await fs.readFile(path.resolve(config.uploadDir, "public", key)); } catch { return null; }
}

const OWN_HOSTS = ["surituk", "workers.dev", "onrender.com", "localhost"];

async function webFlags(urls: string[]): Promise<Flag[]> {
  const key = process.env.GOOGLE_VISION_API_KEY;
  if (!key || !urls.length) return [];
  // First page, a middle page and the last page: enough to recognise a published chapter, cheap on the quota.
  const picks = [...new Set([urls[0], urls[Math.floor(urls.length / 2)], urls[urls.length - 1]])];
  const images: string[] = [];
  for (const u of picks) {
    const buf = await readPage(u);
    if (buf) images.push((await sharp(buf).resize({ width: 800, withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer()).toString("base64"));
  }
  if (!images.length) return [];
  try {
    const r = await fetch(`https://vision.googleapis.com/v1/images:annotate?key=${key}`, {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({ requests: images.map(content => ({ image: { content }, features: [{ type: "WEB_DETECTION", maxResults: 10 }] })) }),
    });
    const j: any = await r.json();
    if (!r.ok) { logger.warn({ status: r.status, err: j?.error?.message }, "vision web detection failed"); return []; }
    const links = new Set<string>(); const names = new Set<string>(); let hits = 0;
    for (const resp of j.responses ?? []) {
      const w = resp.webDetection ?? {};
      const outside = (u: string) => u && !OWN_HOSTS.some(h => u.includes(h));
      const full = (w.fullMatchingImages ?? []).filter((x: any) => outside(x.url));
      const pages = (w.pagesWithMatchingImages ?? []).filter((x: any) => outside(x.url));
      if (full.length || pages.length) hits++;
      for (const p of pages.slice(0, 4)) links.add(p.url);
      for (const f of full.slice(0, 2)) links.add(f.url);
      for (const e of w.webEntities ?? []) if (e.description && (e.score ?? 0) > 0.6) names.add(e.description);
    }
    if (!hits) return [];
    return [{ kind: "web_match", detail: `${hits} of ${images.length} checked page(s) were found on other websites${names.size ? ` — looks like: ${[...names].slice(0, 5).join(", ")}` : ""}`, links: [...links].slice(0, 8) }];
  } catch (e) {
    logger.warn({ err: String(e) }, "vision web detection error");
    return [];
  }
}

/* ---------- The check ---------- */

export type ScanResult = { refuse: string | null; flags: Flag[] };

export async function scanChapter(input: { pages: string[]; creatorId: number; seriesTitle: string; chapterTitle: string }): Promise<ScanResult> {
  const names = input.pages.length
    ? (await db.select({ n: pageFingerprintsTable.originalName }).from(pageFingerprintsTable).where(inArray(pageFingerprintsTable.url, input.pages))).map(r => r.n ?? "")
    : [];
  const [words, prints, web] = await Promise.all([
    wordFlags([input.seriesTitle, input.chapterTitle, ...new Set(names.map(n => n.replace(/[-_ ]?\d{1,4}\.(jpe?g|png|webp|gif)$/i, "")))]),
    fingerprintFlags(input.pages, input.creatorId),
    webFlags(input.pages),
  ]);
  if (prints.banned.length) {
    return { refuse: "These pages match content that was removed from Surituk for copyright. Upload only your own original work.", flags: prints.banned };
  }
  return { refuse: null, flags: [...words, ...prints.flags, ...web] };
}

/** When an admin removes a chapter / story for copyright: remember its pages so the same pictures can't come back under another name. */
export async function banPages(urls: string[], sourceTitle: string, reason: string) {
  if (!urls.length) return 0;
  const rows = await db.select({ hash: pageFingerprintsTable.hash }).from(pageFingerprintsTable).where(inArray(pageFingerprintsTable.url, urls));
  const keep = rows.map(r => r.hash).filter(h => !isBlank(h));
  if (keep.length) await db.insert(bannedFingerprintsTable).values(keep.map(hash => ({ hash, sourceTitle: sourceTitle.slice(0, 200), reason: reason.slice(0, 300) })));
  return keep.length;
}

export async function banStoryPages(mangaId: number, reason: string) {
  const [m] = await db.select({ title: mangaTable.title, cover: mangaTable.coverImage }).from(mangaTable).where(eq(mangaTable.id, mangaId));
  const chs = await db.select({ pages: chaptersTable.pages }).from(chaptersTable).where(eq(chaptersTable.mangaId, mangaId));
  const urls = chs.flatMap(c => c.pages ?? []);
  if (m?.cover) urls.push(m.cover);
  return banPages(urls, m?.title ?? "", reason);
}

/** Old pages uploaded before the shield existed get fingerprints in the background, so copies of them are caught too. */
export async function backfillFingerprints(limit = 300) {
  const rows = await db.execute<{ url: string; creator_id: number; uploaded_by: number | null }>(sql`
    SELECT DISTINCT ON (p.url) p.url, m.creator_id, c.uploaded_by
    FROM chapters c JOIN manga m ON m.id = c.manga_id, unnest(c.pages) AS p(url)
    WHERE NOT EXISTS (SELECT 1 FROM page_fingerprints f WHERE f.url = p.url) LIMIT ${limit}`);
  const list = ((rows as any).rows ?? rows) as { url: string; creator_id: number; uploaded_by: number | null }[];
  let done = 0;
  for (const r of list) {
    const buf = await readPage(r.url);
    const hash = buf ? await fingerprint(buf) : null;
    if (hash === null) continue;
    await db.insert(pageFingerprintsTable).values({ url: r.url, hash, creatorId: r.creator_id, uploadedBy: r.uploaded_by }).onConflictDoNothing();
    done++;
  }
  if (done) logger.info({ done }, "copyright: fingerprinted old pages");
  return done;
}

export function startFingerprintBackfill() {
  const run = () => backfillFingerprints().catch(e => logger.warn({ err: String(e) }, "fingerprint backfill failed"));
  setTimeout(run, 30_000);
  setInterval(run, 15 * 60_000).unref();
}

