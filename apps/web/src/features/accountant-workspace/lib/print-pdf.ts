import { saveBlob } from '../api/receipts-center.api';

/** Opens the print window for a PDF without leaving the page. Resolves once it has opened. */
export function printPdf(blob: Blob, filename = 'receipt.pdf'): Promise<void> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' }));
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.title = 'Print';
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
    frame.src = url;
    frame.onload = () => {
      try {
        frame.contentWindow!.focus();
        frame.contentWindow!.print();
      } catch {
        saveBlob(blob, filename); // This browser will not print a PDF from the page, so hand over the file.
      }
      resolve();
    };
    document.body.appendChild(frame);
    // The frame has to outlive the print window, which the page cannot see closing.
    setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 5 * 60_000);
  });
}
export const base64Pdf = (b64: string): Blob =>
  new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'application/pdf' });
