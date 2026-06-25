import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import FocusPage from "./page";


const push = vi.fn();
const apiGet = vi.fn();
const apiPost = vi.fn();
const apiPatch = vi.fn();

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "11111111-1111-1111-1111-111111111111" }),
  useRouter: () => ({ push }),
}));

vi.mock("@/lib/api-client", () => ({
  api: {
    get: (...args: unknown[]) => apiGet(...args),
    post: (...args: unknown[]) => apiPost(...args),
    patch: (...args: unknown[]) => apiPatch(...args),
  },
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("five-minute focus flow", () => {
  beforeEach(() => {
    push.mockReset();
    apiGet.mockImplementation((path: string) => {
      if (path === "/api/user") {
        return Promise.resolve({ profile: { motivation_feedback: true } });
      }
      return Promise.resolve({
        task: {
          id: "11111111-1111-1111-1111-111111111111",
          title: "Write proposal",
          first_action: "Open the proposal draft",
          first_action_state: "suggested",
          starter_minutes: 5,
        },
      });
    });
    apiPost.mockResolvedValue({
      session: {
        id: "22222222-2222-2222-2222-222222222222",
        task_id: "11111111-1111-1111-1111-111111111111",
        planned_minutes: 5,
        started_at: new Date().toISOString(),
      },
    });
    apiPatch.mockResolvedValue({ session: { outcome: "completed" } });
  });

  it("offers Made progress, Continue, and Stop for now", async () => {
    render(<FocusPage />);
    expect(await screen.findByText("Write proposal")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "I made progress" }));
    expect(screen.getByRole("button", { name: "Made progress" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop for now" })).toBeInTheDocument();
  });
});
