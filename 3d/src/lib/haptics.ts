export type HapticStyle = "light" | "soft" | "success";

export function haptic(style: HapticStyle): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  navigator.vibrate(style === "success" ? [14, 24, 18] : style === "light" ? 10 : 6);
}
