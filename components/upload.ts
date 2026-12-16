// Reads an uploaded document in the browser. Nothing is uploaded to the server: only the extracted text is analysed.

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const READ_TIMEOUT_MS = 20_000;

const PASTE = "copy the text into the box instead.";
const OFFLINE = "Couldn't load the file reader. Check your connection and try again.";
const damaged = (kind: string) => `That file looks damaged or isn't really a ${kind}. Save it again, or ${PASTE}`;

/** Every failure is an Error with a plain-English message for the page. */
export async function readDocument(file: File): Promise<string> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`That file is ${(file.size / 1024 / 1024).toFixed(1)} MB; the limit is 2 MB.`);
  const ext = file.name.toLowerCase().split(".").pop();
  if (ext !== "txt" && ext !== "docx" && ext !== "pdf") throw new Error(`ClearSpec reads PDF, DOCX and TXT files. For anything else, ${PASTE}`);
  if (file.size === 0) throw new Error("That file is empty.");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, fail) => {
    timer = setTimeout(() => fail(new Error(`Reading the file took too long. Try a smaller file, or ${PASTE}`)), READ_TIMEOUT_MS);
  });
  const text = await Promise.race([extract(file, ext), timeout]).finally(() => clearTimeout(timer));
  if (text.includes("\u0000")) throw new Error(`That doesn't look like a text file. Upload a PDF, DOCX or TXT, or ${PASTE}`);
  if (!text.trim()) throw new Error(`There's no text in that file. If it's a scan or a photo, ${PASTE}`);
  return text;
}

/** PDF and DOCX parsers are loaded only when such a file is chosen, so they don't weigh on the page. */
async function extract(file: File, ext: "txt" | "docx" | "pdf"): Promise<string> {
  if (ext === "txt") return file.text();
  const load = <T,>(p: Promise<T>) => p.catch((): never => {
    throw new Error(OFFLINE);
  });
  const failed = (kind: string) => (e: unknown): never => {
    throw new Error(!navigator.onLine ? OFFLINE : (e as Error).name === "PasswordException" ? `This PDF is password-protected. Remove the password, or ${PASTE}` : damaged(kind));
  };
  if (ext === "docx") {
    const { default: mammoth } = await load(import("mammoth"));
    return (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() }).catch(failed("Word document"))).value;
  }
  const pdfjs = await load(import("pdfjs-dist"));
  // The bundler copies the worker file and gives its URL; pdfjs starts (and on destroy, ends) a worker per document.
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  // pdfjs 6 no longer evaluates font code (the CVE-2024-4367 path), so no extra hardening option is needed.
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const content = await (await doc.getPage(i)).getTextContent();
      pages.push(content.items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : "") : "")).join(""));
    }
    return pages.join("\n\n");
  } catch (e) {
    return failed("PDF")(e);
  } finally {
    await task.destroy();
  }
}
