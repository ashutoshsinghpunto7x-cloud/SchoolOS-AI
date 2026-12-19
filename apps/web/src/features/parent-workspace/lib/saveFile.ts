/** The Android app shows the site inside a WebView, which cannot save or print files. */
export const inAndroidApp = () => /;\s*wv\)/.test(navigator.userAgent);

export function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
