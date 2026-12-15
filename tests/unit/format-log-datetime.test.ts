import { describe, expect, it } from "vitest";
import {
  WHEN_RECENT_MS,
  formatLogDateTime,
  formatLogDateTimeParts,
  formatRelativeTime,
  formatWhenLabel,
} from "@shared/format-log-datetime";

describe("formatLogDateTimeParts", () => {
  it("formats without ms", () => {
    expect(formatLogDateTimeParts(2026, 7, 29, 15, 42, 52)).toBe("2026-07-29 15:42:52");
  });

  it("formats with ms", () => {
    expect(formatLogDateTimeParts(2026, 7, 29, 15, 42, 52, 443)).toBe("2026-07-29 15:42:52.443");
  });
});

describe("formatRelativeTime", () => {
  it("uses English relative phrases", () => {
    const now = Date.parse("2026-09-02T18:00:00.000Z");
    expect(formatRelativeTime("2026-09-02T17:50:00.000Z", now)).toBe("10 minutes ago");
    expect(formatRelativeTime("2026-09-02T15:00:00.000Z", now)).toBe("3 hours ago");
  });

  it("returns the raw string for invalid ISO", () => {
    expect(formatRelativeTime("not-a-date")).toBe("not-a-date");
  });
});

describe("formatWhenLabel", () => {
  const now = Date.parse("2026-09-02T18:00:00.000Z");

  it("shows English relative within 24 hours with absolute tooltip", () => {
    const iso = "2026-09-02T12:00:00.000Z";
    const label = formatWhenLabel(iso, now);
    expect(label.primary).toBe("6 hours ago");
    expect(label.tooltip).toBe(formatLogDateTime(iso));
  });

  it("shows absolute past the 24h threshold with relative tooltip", () => {
    const iso = new Date(now - WHEN_RECENT_MS - 60_000).toISOString();
    const label = formatWhenLabel(iso, now);
    expect(label.primary).toBe(formatLogDateTime(iso));
    expect(label.tooltip).toMatch(/ago|yesterday|day/i);
  });

  it("treats exactly 24 hours as absolute (not recent)", () => {
    const iso = new Date(now - WHEN_RECENT_MS).toISOString();
    const label = formatWhenLabel(iso, now);
    expect(label.primary).toBe(formatLogDateTime(iso));
  });

  it("keeps relative just under 24 hours", () => {
    const iso = new Date(now - WHEN_RECENT_MS + 60_000).toISOString();
    const label = formatWhenLabel(iso, now);
    expect(label.primary).toMatch(/ago|hour|minute|second|yesterday/i);
    expect(label.primary).not.toMatch(/^\d{4}-\d{2}-\d{2}/);
  });

  it("returns the raw string for invalid ISO", () => {
    expect(formatWhenLabel("nope")).toEqual({
      primary: "nope",
      tooltip: "nope",
    });
  });
});

describe("formatLogDateTime", () => {
  it("formats a Date in local wall-clock", () => {
    const date = new Date(2026, 6, 29, 15, 42, 52, 0);
    expect(formatLogDateTime(date)).toBe("2026-07-29 15:42:52");
  });

  it("returns em dash for nullish", () => {
    expect(formatLogDateTime(null)).toBe("—");
    expect(formatLogDateTime(undefined)).toBe("—");
  });

  it("returns original string when unparsable and no fallback override", () => {
    expect(formatLogDateTime("not-a-date")).toBe("not-a-date");
  });
});
