export function useI18n(): { locale: string } {
  const locale = typeof navigator !== "undefined" ? navigator.language || "en" : "en";
  return { locale };
}
