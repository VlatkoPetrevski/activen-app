import type { BriefingDto } from "@activen/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { Api } from "../src/api/api.js";
import { ApiProvider } from "../src/api/ApiContext.js";
import { demoAiText } from "../src/api/demo-ai.js";
import { I18nProvider } from "../src/i18n/I18nContext.js";
import { AiAdvice } from "../src/training/AiAdvice.js";

const base = (over: Partial<BriefingDto> = {}): BriefingDto =>
  ({
    athleteId: "a",
    calendarDate: "2026-12-23",
    readiness: {
      calendarDate: "2026-12-23",
      score: 58,
      level: "moderate",
      confidence: "high",
      vendorReadiness: null,
      factors: [
        { key: "restingHr", status: "poor", score: 20, value: 57, baseline: 49, unit: "bpm" },
        { key: "sleep", status: "good", score: 90, value: 27000, baseline: 28800, unit: "seconds" },
      ],
    },
    advice: {
      verdict: "ease_off",
      intensity: "hard",
      reason: { kind: "all_good" },
      change: null,
      needsAttention: false,
    },
    planEntry: { kind: "workout", description: "6 × 1 km" },
    today: null,
    morningInput: null,
    ...over,
  }) as BriefingDto;

function show(ui: React.ReactNode, api: Partial<Api>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ApiProvider api={api as Api}>
        <I18nProvider locale="mk">
          <MemoryRouter>{ui}</MemoryRouter>
        </I18nProvider>
      </ApiProvider>
    </QueryClientProvider>,
  );
}

describe("AiAdvice", () => {
  it("asks again while the tip is being written, then shows it", async () => {
    const briefingAi = vi
      .fn()
      .mockResolvedValueOnce({ status: "pending", text: null, feedback: null })
      .mockResolvedValue({ status: "ready", text: "Држи Z2 денес.", feedback: null });
    show(
      <AiAdvice briefing={base({ ai: { status: "pending", text: null, feedback: null } })} own />,
      {
        briefingAi,
      },
    );
    expect(screen.getByRole("status")).toHaveTextContent("AI го пишува советот");
    expect(await screen.findByText("Држи Z2 денес.", {}, { timeout: 6000 })).toBeInTheDocument();
    expect(briefingAi).toHaveBeenCalledWith("2026-12-23");
  });

  it("puts a failed vote back", async () => {
    const briefingAiFeedback = vi.fn().mockRejectedValue(new Error("offline"));
    show(
      <AiAdvice briefing={base({ ai: { status: "ready", text: "Текст.", feedback: null } })} own />,
      {
        briefingAiFeedback,
      },
    );
    const up = screen.getByRole("button", { name: "Корисно" });
    await userEvent.click(up);
    expect(up).toHaveAttribute("aria-pressed", "false");
  });

  it("shows the coach the athlete's verdict, and nothing for states that are the athlete's own", () => {
    const { rerender } = show(
      <AiAdvice
        briefing={base({ ai: { status: "ready", text: "Текст.", feedback: -1 } })}
        own={false}
      />,
      {},
    );
    expect(screen.getByText("Спортистот: не е корисно")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Корисно" })).toBeNull();
    rerender(<></>);
    const off = show(
      <AiAdvice
        briefing={base({ ai: { status: "off", text: null, feedback: null } })}
        own={false}
      />,
      {},
    );
    expect(off.container).toBeEmptyDOMElement();
  });
});

describe("demo AI text", () => {
  it("names the weakest factor with its numbers and never contradicts the decision", () => {
    const mk = demoAiText(base(), "mk");
    expect(mk).toContain("Пулсот во мирување е 57, 8 над вообичаените 49");
    expect(mk).toContain("скратената верзија");
    const en = demoAiText(base({ advice: { ...base().advice, verdict: "rest" } }), "en");
    expect(en).toContain("Rest today");
    expect(en).not.toContain("water");
    const fine = demoAiText(
      base({
        advice: { ...base().advice, verdict: "as_planned" },
        readiness: { ...base().readiness, factors: [] },
      }),
      "en",
    );
    expect(fine).toMatch(/^Your night and heart rate are within your usual range\. Warm up/);
  });
  it("speaks of sleep and HRV when they are the weakest", () => {
    const sleep = base({
      readiness: {
        ...base().readiness,
        factors: [
          {
            key: "sleep",
            status: "poor",
            score: 10,
            value: 18000,
            baseline: 28800,
            unit: "seconds",
          },
        ],
      },
    });
    expect(demoAiText(sleep, "mk")).toContain("Спиеше околу 5 ч, помалку од твоите 8 ч.");
    const hrv = base({
      readiness: {
        ...base().readiness,
        factors: [{ key: "hrv", status: "fair", score: 50, value: 41.6, baseline: 60, unit: "ms" }],
      },
    });
    expect(demoAiText(hrv, "en")).toContain("HRV is 42 ms against your usual 60");
  });
});
