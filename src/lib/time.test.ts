import { describe, expect, it } from "vitest";
import {
  dueLabel,
  nextDayStartInTimeZone,
  startOfDayInTimeZone,
  startOfWeekInTimeZone,
  startOfWeekIso,
} from "./time";

describe("timezone-aware date helpers", () => {
  it("returns Monday midnight for UTC", () => {
    expect(startOfWeekIso(new Date("2026-06-24T15:30:00.000Z"))).toBe(
      "2026-06-22T00:00:00.000Z",
    );
  });

  it("uses the user's timezone for day and week boundaries", () => {
    const now = new Date("2026-06-24T20:00:00.000Z"); // June 25 in India
    expect(startOfDayInTimeZone("Asia/Kolkata", now)).toBe("2026-06-24T18:30:00.000Z");
    expect(nextDayStartInTimeZone("Asia/Kolkata", now)).toBe("2026-06-25T18:30:00.000Z");
    expect(startOfWeekInTimeZone("Asia/Kolkata", now)).toBe("2026-06-21T18:30:00.000Z");
  });

  it("uses gentle due labels", () => {
    const now = new Date("2026-06-24T12:00:00.000Z");
    expect(dueLabel(null, "UTC", now)).toBeNull();
    expect(dueLabel("2026-06-25T12:00:00.000Z", "UTC", now)).toBe("Tomorrow");
    expect(dueLabel("2026-06-27T12:00:00.000Z", "UTC", now)).toBe("In 3 days");
  });
});
