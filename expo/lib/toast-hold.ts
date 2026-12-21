/** How long a message stays on screen, in seconds. 0 keeps it until it is dismissed. */
export const TOAST_SECONDS = [10, 20, 30, 60, 0] as const;
export const DEFAULT_TOAST_SECONDS = 30;

let seconds: number = DEFAULT_TOAST_SECONDS;

export function setToastHold(next: number | undefined) {
  seconds = next !== undefined && (TOAST_SECONDS as readonly number[]).includes(next) ? next : DEFAULT_TOAST_SECONDS;
}

export const toastHoldMs = () => seconds * 1000;
