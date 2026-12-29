export function navigate(_path: string): void {
  if (typeof window !== "undefined" && window.history.length > 1) window.history.back();
}
