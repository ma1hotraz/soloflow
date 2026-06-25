import { describe, expect, it } from "vitest";
import { taskPatternKey } from "./preferences";

describe("user-specific preference signatures", () => {
  it("creates stable reusable keys without task ids", () => {
    const first = taskPatternKey("Send the revised proposal to John", "category_id");
    const second = taskPatternKey("Please send John the revised proposal", "category_id");
    expect(first).toBe(second);
    expect(first).not.toMatch(/[0-9a-f]{8}-[0-9a-f-]{27,}/i);
  });
});
