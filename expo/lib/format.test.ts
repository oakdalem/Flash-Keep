import { expect, test } from "bun:test";

import { when } from "./format";

test("times are shown the US way, on a 12-hour clock", () => {
  const now = new Date(2026, 11, 19, 15, 0).getTime();
  expect(when(new Date(2026, 11, 19, 14, 2).getTime(), now)).toBe("today 2:02 PM");
  expect(when(new Date(2026, 11, 18, 0, 5).getTime(), now)).toBe("yesterday 12:05 AM");
  expect(when(new Date(2026, 11, 12, 12, 30).getTime(), now)).toBe("Dec 12, 12:30 PM");
});
