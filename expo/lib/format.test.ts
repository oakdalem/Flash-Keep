import { afterEach, expect, test } from "bun:test";

import { setTimeStyle, styleOf, when } from "./format";

const now = new Date(2026, 11, 19, 15, 0).getTime();
afterEach(() => setTimeStyle({ hour24: false, dayFirst: false }));

test("a device set the US way shows a 12-hour clock with the month first", () => {
  setTimeStyle({ hour24: false, dayFirst: false });
  expect(when(new Date(2026, 11, 19, 14, 2).getTime(), now)).toBe("today 2:02 PM");
  expect(when(new Date(2026, 11, 18, 0, 5).getTime(), now)).toBe("yesterday 12:05 AM");
  expect(when(new Date(2026, 11, 12, 12, 30).getTime(), now)).toBe("Dec 12, 12:30 PM");
});

test("a device set to a 24-hour clock and day first shows times that way", () => {
  setTimeStyle({ hour24: true, dayFirst: true });
  expect(when(new Date(2026, 11, 19, 14, 2).getTime(), now)).toBe("today 14:02");
  expect(when(new Date(2026, 11, 18, 0, 5).getTime(), now)).toBe("yesterday 00:05");
  expect(when(new Date(2026, 11, 12, 12, 30).getTime(), now)).toBe("12 Dec, 12:30");
});

test("the two choices are separate: a 24-hour clock can go with the month first", () => {
  setTimeStyle({ hour24: true, dayFirst: false });
  expect(when(new Date(2026, 11, 12, 9, 5).getTime(), now)).toBe("Dec 12, 09:05");
});

test("a region's own way of writing times is recognised", () => {
  expect(styleOf("en-US")).toEqual({ hour24: false, dayFirst: false });
  expect(styleOf("de-DE")).toEqual({ hour24: true, dayFirst: true });
  expect(styleOf("en-GB").dayFirst).toBe(true);
  expect(styleOf("not a region!")).toEqual({ hour24: false, dayFirst: false });
});
