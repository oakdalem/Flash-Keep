const pad = (n: number) => String(n).padStart(2, "0");

/** How this device writes times and dates: a 24-hour clock or AM/PM, and the day before the month or after it. */
export type TimeStyle = { hour24: boolean; dayFirst: boolean };

let style: TimeStyle = { hour24: false, dayFirst: false };

/** Set from the device's own settings when the app starts and when it comes back to the front. */
export function setTimeStyle(next: TimeStyle) {
  style = next;
}

/** What a region writes by default ("en-US", "de-DE"; nothing means this device's own). Month first with AM/PM when it cannot be told. */
export function styleOf(tag?: string): TimeStyle {
  try {
    const hour = new Intl.DateTimeFormat(tag, { hour: "numeric" }).format(new Date(2000, 0, 1, 13));
    const date = new Intl.DateTimeFormat(tag, { month: "numeric", day: "numeric" }).format(new Date(2000, 10, 22));
    const day = date.indexOf("22");
    const month = date.indexOf("11");
    return { hour24: hour.includes("13"), dayFirst: day >= 0 && month >= 0 && day < month };
  } catch {
    return { hour24: false, dayFirst: false };
  }
}

/** "2:02 PM", or "14:02" on a device set to a 24-hour clock. */
export function clock(d: Date): string {
  const h = d.getHours();
  if (style.hour24) return `${pad(h)}:${pad(d.getMinutes())}`;
  return `${h % 12 || 12}:${pad(d.getMinutes())} ${h < 12 ? "AM" : "PM"}`;
}

/** "today 2:02 PM", "yesterday 9:15 AM", "Dec 12, 2:02 PM"; "12 Dec, 14:02" where the day is written first. */
export function when(ts: number, now = Date.now()): string {
  const d = new Date(ts);
  const time = clock(d);
  const day = (t: number) => {
    const x = new Date(t);
    return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  };
  const diff = Math.round((day(now) - day(ts)) / 86400000);
  if (diff === 0) return `today ${time}`;
  if (diff === 1) return `yesterday ${time}`;
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()];
  return style.dayFirst ? `${d.getDate()} ${month}, ${time}` : `${month} ${d.getDate()}, ${time}`;
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
