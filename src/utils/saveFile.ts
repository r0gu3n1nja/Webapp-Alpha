/** Starts a browser download of the blob under the file name. */
export function saveFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Revoked later: some browsers start reading the URL after click() returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
