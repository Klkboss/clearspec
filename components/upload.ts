// Reads an uploaded document in the browser. Nothing is uploaded to the server: only the extracted text is analysed.

export const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** PDF and DOCX parsers are loaded only when such a file is chosen, so they don't weigh on the page. */
export async function readDocument(file: File): Promise<string> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`That file is ${(file.size / 1024 / 1024).toFixed(1)} MB; the limit is 2 MB.`);
  const ext = file.name.toLowerCase().split(".").pop();
  if (ext === "txt") return file.text();
  if (ext === "docx") {
    const { default: mammoth } = await import("mammoth");
    return (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
  }
  if (ext === "pdf") {
    const pdfjs = await import("pdfjs-dist");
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
    } finally {
      await task.destroy();
    }
  }
  throw new Error("Upload a PDF, DOCX or TXT file.");
}
