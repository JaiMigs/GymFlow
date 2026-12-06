import { describe, expect, it } from "vitest";

import {
  addDaysToYmd,
  diffDaysYmd,
  formatManilaDate,
  formatManilaDateTime,
  formatPhp,
  getManilaCompactDate,
  getManilaCompactTimestamp,
  getManilaDayRangeUTC,
  getManilaHourAndDow,
  getManilaToday,
} from "../src/lib/date";

describe("Asia/Manila (UTC+8) date & currency utilities", () => {
  describe("getManilaToday & getManilaCompactDate across UTC midnight boundaries", () => {
    it("treats 15:59:59.999 UTC as the same calendar day in Manila (23:59:59.999 PHT)", () => {
      const utcJustBeforePhtMidnight = new Date("2026-12-06T15:59:59.999Z");
      expect(getManilaToday(utcJustBeforePhtMidnight)).toBe("2026-12-06");
      expect(getManilaCompactDate(utcJustBeforePhtMidnight)).toBe("20261206");
    });

    it("rolls over to the next calendar day at exactly 16:00:00.000 UTC (00:00:00 PHT)", () => {
      const utcAtPhtMidnight = new Date("2026-12-06T16:00:00.000Z");
      expect(getManilaToday(utcAtPhtMidnight)).toBe("2026-12-07");
      expect(getManilaCompactDate(utcAtPhtMidnight)).toBe("20261207");
    });

    it("resolves 16:30 UTC as the next day 00:30 PHT", () => {
      const utc1630 = new Date("2026-12-06T16:30:00.000Z");
      expect(getManilaToday(utc1630)).toBe("2026-12-07");
      expect(getManilaCompactDate(utc1630)).toBe("20261207");
      expect(getManilaCompactTimestamp(utc1630)).toBe("20261207-003000");
    });

    it("handles UTC year boundary (Dec 31 16:00 UTC = Jan 1 00:00 PHT)", () => {
      const newYearManila = new Date("2026-12-31T16:00:00.000Z");
      expect(getManilaToday(newYearManila)).toBe("2027-01-01");
      expect(getManilaCompactDate(newYearManila)).toBe("20270101");
    });

    it("handles leap year Feb 29 vs non-leap year Mar 1 in Manila", () => {
      expect(getManilaToday(new Date("2024-02-28T16:30:00.000Z"))).toBe(
        "2024-02-29"
      );
      expect(getManilaToday(new Date("2025-02-28T16:30:00.000Z"))).toBe(
        "2025-03-01"
      );
    });
  });

  describe("addDaysToYmd & diffDaysYmd", () => {
    it("adds positive, zero, and negative days across month/year boundaries", () => {
      expect(addDaysToYmd("2026-12-07", 0)).toBe("2026-12-07");
      expect(addDaysToYmd("2026-12-07", 30)).toBe("2027-01-06");
      expect(addDaysToYmd("2026-12-31", 1)).toBe("2027-01-01");
      expect(addDaysToYmd("2027-01-01", -1)).toBe("2026-12-31");
      expect(addDaysToYmd("2024-02-28", 1)).toBe("2024-02-29");
      expect(addDaysToYmd("2025-02-28", 1)).toBe("2025-03-01");
    });

    it("computes exact signed whole-day differences", () => {
      expect(diffDaysYmd("2026-12-07", "2026-12-07")).toBe(0);
      expect(diffDaysYmd("2026-12-12", "2026-12-07")).toBe(5);
      expect(diffDaysYmd("2026-12-06", "2026-12-07")).toBe(-1);
      expect(diffDaysYmd("2024-03-01", "2024-02-28")).toBe(2);
      expect(diffDaysYmd("2025-03-01", "2025-02-28")).toBe(1);
    });

    it("preserves remaining days cleanly across freeze/unfreeze round-trip", () => {
      const originalEndDate = "2026-12-27";
      const freezeDate = "2026-12-07";
      const bankedDays = Math.max(0, diffDaysYmd(originalEndDate, freezeDate));
      expect(bankedDays).toBe(20);

      const resumeDate = "2027-01-10";
      const resumedEndDate = addDaysToYmd(resumeDate, bankedDays);
      expect(resumedEndDate).toBe("2027-01-30");
      expect(diffDaysYmd(resumedEndDate, resumeDate)).toBe(20);
    });

    it("throws on malformed YYYY-MM-DD strings", () => {
      expect(() => addDaysToYmd("2026/12/07", 1)).toThrow();
      expect(() => diffDaysYmd("12-07-2026", "2026-12-07")).toThrow();
    });
  });

  describe("getManilaDayRangeUTC", () => {
    it("returns exact [16:00Z prev day, 16:00Z same day) bounds for a PHT day", () => {
      const range = getManilaDayRangeUTC("2026-12-07");
      expect(range.start.toISOString()).toBe("2026-12-06T16:00:00.000Z");
      expect(range.endExclusive.toISOString()).toBe("2026-12-07T16:00:00.000Z");
      expect(range.endExclusive.getTime() - range.start.getTime()).toBe(
        86_400_000
      );
    });

    it("correctly includes 16:30 UTC on the next PHT day and excludes 15:59:59 UTC", () => {
      const rangeDec7 = getManilaDayRangeUTC("2026-12-07");
      const dec6LatePht = new Date("2026-12-06T15:59:59.999Z");
      const dec7EarlyPht = new Date("2026-12-06T16:30:00.000Z");
      const dec8MidnightPht = new Date("2026-12-07T16:00:00.000Z");

      expect(dec6LatePht >= rangeDec7.start).toBe(false);
      expect(
        dec7EarlyPht >= rangeDec7.start &&
          dec7EarlyPht < rangeDec7.endExclusive
      ).toBe(true);
      expect(dec8MidnightPht < rangeDec7.endExclusive).toBe(false);
    });

    it("handles year-end range Dec 31 -> Jan 1", () => {
      const range = getManilaDayRangeUTC("2026-12-31");
      expect(range.start.toISOString()).toBe("2026-12-30T16:00:00.000Z");
      expect(range.endExclusive.toISOString()).toBe("2026-12-31T16:00:00.000Z");
    });
  });

  describe("getManilaHourAndDow", () => {
    it("normalizes PHT midnight (00:00) to hour 0 and advances dayOfWeek at 16:00 UTC", () => {
      // 2026-12-06 is Sunday; 16:00 UTC is Monday Dec 7 00:00 PHT
      expect(getManilaHourAndDow("2026-12-06T16:00:00.000Z")).toEqual({
        dayOfWeek: 1,
        hour: 0,
      });
      // 16:30 UTC is Monday Dec 7 00:30 PHT
      expect(getManilaHourAndDow("2026-12-06T16:30:00.000Z")).toEqual({
        dayOfWeek: 1,
        hour: 0,
      });
      // 15:59:59 UTC is Sunday Dec 6 23:59:59 PHT
      expect(getManilaHourAndDow("2026-12-06T15:59:59.000Z")).toEqual({
        dayOfWeek: 0,
        hour: 23,
      });
    });

    it("maps Sunday through Saturday indices (0..6) in Asia/Manila", () => {
      expect(getManilaHourAndDow("2026-12-05T16:00:00.000Z")).toEqual({
        dayOfWeek: 0, // Sun
        hour: 0,
      });
      expect(getManilaHourAndDow("2026-12-12T04:00:00.000Z")).toEqual({
        dayOfWeek: 6, // Sat 12:00 PHT
        hour: 12,
      });
      expect(getManilaHourAndDow("2026-12-07")).toEqual({
        dayOfWeek: 1, // Mon 00:00 PHT
        hour: 0,
      });
    });

    it("throws on invalid date input", () => {
      expect(() => getManilaHourAndDow("not-a-date")).toThrow();
      expect(() => getManilaHourAndDow(new Date("invalid"))).toThrow();
    });
  });

  describe("formatManilaDate, formatManilaDateTime & formatPhp", () => {
    it("formats Manila dates consistently across UTC midnight boundaries", () => {
      expect(formatManilaDate("2026-12-06T16:30:00.000Z")).toContain(
        "Dec 7, 2026"
      );
      expect(formatManilaDate("2026-12-06")).toContain("Dec 6, 2026");
      expect(formatManilaDateTime("2026-12-06T16:30:00.000Z")).toMatch(
        /Dec 7, 2026.*12:30\s*AM/i
      );
    });

    it("formats Philippine Peso amounts with two decimal places and safe fallback", () => {
      expect(formatPhp(500)).toBe("₱500.00");
      expect(formatPhp("1500.5")).toBe("₱1,500.50");
      expect(formatPhp(0)).toBe("₱0.00");
      expect(formatPhp("invalid")).toBe("₱0.00");
      expect(formatPhp(Number.NaN)).toBe("₱0.00");
    });
  });
});
