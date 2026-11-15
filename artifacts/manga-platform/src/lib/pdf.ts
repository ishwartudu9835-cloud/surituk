/**
 * Turns a PDF into one image per page, entirely in the browser (pdf.js),
 * so creators can upload a chapter as a single PDF.
 */
export async function pdfToImages(
  file: File,
  onProgress?: (done: number, total: number) => void,
  opts: { maxWidth?: number; quality?: number; maxPages?: number } = {},
): Promise<File[]> {
  const phone = typeof navigator !== "undefined" && /iPhone|iPad|Android/i.test(navigator.userAgent);
  const { maxWidth = phone ? 1200 : 1400, quality = 0.85, maxPages = 200 } = opts;
  // The legacy build carries polyfills: the modern one uses JS features iPhone Safari doesn't have yet.
  await import("./pdfPolyfills");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (!pdfjs.GlobalWorkerOptions.workerPort) {
    try {
      pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL("./pdfWorker.ts", import.meta.url), { type: "module" });
    } catch {
      // Very old browsers without module workers: let pdf.js load its worker the normal way.
      pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
    }
  }

  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  } catch (e: any) {
    const name = e?.name ?? "";
    throw new Error(name === "PasswordException" ? "This PDF is password-protected. Remove the password and try again."
      : name === "InvalidPDFException" ? "This file is not a valid PDF."
      : `Could not open this PDF (${e?.message ?? "unknown error"}). Try uploading the pages as JPG images instead.`);
  }
  const total = Math.min(doc.numPages, maxPages);
  const base = file.name.replace(/\.pdf$/i, "");
  const out: File[] = [];

  for (let i = 1; i <= total; i++) {
    const page = await doc.getPage(i);
    const unscaled = page.getViewport({ scale: 1 });
    const scale = Math.min(maxWidth / unscaled.width, 3);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const blob: Blob = await new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error("Could not convert page"))), "image/jpeg", quality));
    out.push(new File([blob], `${base}-${String(i).padStart(3, "0")}.jpg`, { type: "image/jpeg" }));
    page.cleanup();
    canvas.width = canvas.height = 0;
    onProgress?.(i, total);
  }
  await doc.cleanup();
  return out;
}
