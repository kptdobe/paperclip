// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { AgentBrainTab } from "./AgentBrainTab";

const mockAgentsApi = vi.hoisted(() => ({
  brain: vi.fn(),
  brainFile: vi.fn(),
}));

vi.mock("../api/agents", () => ({
  agentsApi: mockAgentsApi,
}));

vi.mock("./MarkdownBody", () => ({
  MarkdownBody: ({ children }: { children: ReactNode }) => (
    <div data-testid="markdown-body">{children}</div>
  ),
}));

vi.mock("@/lib/router", () => ({
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
    <a href={to} {...props}>{children}</a>
  ),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

async function flushReact() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => window.setTimeout(resolve, 0));
  });
}

async function waitFor(assertion: () => void, attempts = 30) {
  let lastError: unknown;
  for (let i = 0; i < attempts; i += 1) {
    await flushReact();
    try {
      assertion();
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

function buildManifest(overrides: Partial<{ life: string[]; memory: string[]; tacit: boolean }>) {
  return {
    agentId: "agent-1",
    companyId: "company-1",
    agentHome: "/tmp/agent-1",
    sections: [
      {
        key: "life",
        root: "/tmp/agent-1/life",
        exists: (overrides.life ?? []).length > 0,
        isFile: false,
        files: (overrides.life ?? []).map((path) => ({
          path,
          size: 100,
          mtime: "2026-05-07T00:00:00.000Z",
        })),
      },
      {
        key: "memory",
        root: "/tmp/agent-1/memory",
        exists: (overrides.memory ?? []).length > 0,
        isFile: false,
        files: (overrides.memory ?? []).map((path) => ({
          path,
          size: 100,
          mtime: "2026-05-07T00:00:00.000Z",
        })),
      },
      {
        key: "MEMORY.md",
        root: "/tmp/agent-1/MEMORY.md",
        exists: Boolean(overrides.tacit),
        isFile: true,
        files: overrides.tacit
          ? [{ path: "MEMORY.md", size: 50, mtime: "2026-05-07T00:00:00.000Z" }]
          : [],
      },
    ],
  };
}

function newQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

describe("AgentBrainTab", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    document.body.innerHTML = "";
    vi.clearAllMocks();
  });

  it("renders an empty state when the manifest has no files", async () => {
    mockAgentsApi.brain.mockResolvedValue(buildManifest({}));

    await act(async () => {
      root.render(
        <QueryClientProvider client={newQueryClient()}>
          <AgentBrainTab agentId="agent-1" agentUrlKey="alex" companyId="company-1" companyPrefix="COR" />
        </QueryClientProvider>,
      );
    });
    await waitFor(() => {
      expect(container.querySelector('[data-testid="brain-empty-state"]')).not.toBeNull();
    });
    expect(mockAgentsApi.brain).toHaveBeenCalledWith("agent-1", "company-1");
    expect(mockAgentsApi.brainFile).not.toHaveBeenCalled();

    const skillsLink = container.querySelector("a");
    expect(skillsLink?.getAttribute("href")).toBe("/COR/agents/alex/skills");
  });

  it("renders all three sections when populated, with daily notes sorted newest-first", async () => {
    mockAgentsApi.brain.mockResolvedValue(
      buildManifest({
        life: ["Projects/cor-1.md", "Areas/observability.md", "loose-fact.md"],
        memory: ["2026-05-05.md", "2026-05-07.md", "2026-05-06.md"],
        tacit: true,
      }),
    );

    await act(async () => {
      root.render(
        <QueryClientProvider client={newQueryClient()}>
          <AgentBrainTab agentId="agent-1" agentUrlKey="alex" companyId="company-1" companyPrefix="COR" />
        </QueryClientProvider>,
      );
    });
    await waitFor(() => {
      expect(container.querySelector('[data-testid="brain-tab"]')).not.toBeNull();
    });

    const text = container.textContent ?? "";
    expect(text).toContain("Tacit knowledge");
    expect(text).toContain("Daily notes");
    expect(text).toContain("Knowledge graph");
    expect(text).toContain("MEMORY.md");

    const dailyButtons = [...container.querySelectorAll("button")]
      .map((b) => b.textContent?.trim())
      .filter((label) => label?.match(/^2026-05-\d{2}\.md$/));
    expect(dailyButtons).toEqual(["2026-05-07.md", "2026-05-06.md", "2026-05-05.md"]);

    expect(text).toContain("Projects");
    expect(text).toContain("Areas");
    expect(text).toContain("Other");
  });

  it("renders an error state when the brain manifest fetch fails", async () => {
    mockAgentsApi.brain.mockRejectedValue(new ApiError("forbidden", 403, null));

    await act(async () => {
      root.render(
        <QueryClientProvider client={newQueryClient()}>
          <AgentBrainTab agentId="agent-1" agentUrlKey="alex" companyId="company-1" companyPrefix="COR" />
        </QueryClientProvider>,
      );
    });
    await waitFor(() => {
      const alert = container.querySelector('[role="alert"]');
      expect(alert).not.toBeNull();
      expect(alert?.textContent).toContain("Could not load this agent's brain.");
      expect(alert?.textContent).toContain("forbidden");
    });
  });

  it("fetches the selected file via the file route with the section-prefixed path", async () => {
    mockAgentsApi.brain.mockResolvedValue(
      buildManifest({
        life: ["Projects/cor-1.md"],
        memory: ["2026-05-07.md"],
        tacit: true,
      }),
    );
    mockAgentsApi.brainFile.mockResolvedValue({
      path: "memory/2026-05-07.md",
      size: 42,
      mtime: "2026-05-07T00:00:00.000Z",
      content: "# notes",
      section: "memory",
    });

    await act(async () => {
      root.render(
        <QueryClientProvider client={newQueryClient()}>
          <AgentBrainTab agentId="agent-1" agentUrlKey="alex" companyId="company-1" companyPrefix="COR" />
        </QueryClientProvider>,
      );
    });
    await waitFor(() => {
      expect(container.querySelector('[data-testid="brain-tab"]')).not.toBeNull();
    });

    const dailyButton = [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.trim() === "2026-05-07.md");
    expect(dailyButton).toBeTruthy();

    await act(async () => {
      dailyButton!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await waitFor(() => {
      expect(container.querySelector('[data-testid="markdown-body"]')).not.toBeNull();
    });

    expect(mockAgentsApi.brainFile).toHaveBeenCalledWith(
      "agent-1",
      "memory/2026-05-07.md",
      "company-1",
    );
    expect(mockAgentsApi.brainFile).toHaveBeenCalledTimes(1);
  });

  it("fetches MEMORY.md without a sub-path when the tacit row is selected", async () => {
    mockAgentsApi.brain.mockResolvedValue(buildManifest({ tacit: true }));
    mockAgentsApi.brainFile.mockResolvedValue({
      path: "MEMORY.md",
      size: 10,
      mtime: "2026-05-07T00:00:00.000Z",
      content: "tacit",
      section: "MEMORY.md",
    });

    await act(async () => {
      root.render(
        <QueryClientProvider client={newQueryClient()}>
          <AgentBrainTab agentId="agent-1" agentUrlKey="alex" companyId="company-1" companyPrefix="COR" />
        </QueryClientProvider>,
      );
    });
    await waitFor(() => {
      expect(container.querySelector('[data-testid="brain-tab"]')).not.toBeNull();
    });

    const tacitButton = [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.trim() === "MEMORY.md");
    expect(tacitButton).toBeTruthy();

    await act(async () => {
      tacitButton!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await waitFor(() => {
      expect(container.querySelector('[data-testid="markdown-body"]')).not.toBeNull();
    });

    expect(mockAgentsApi.brainFile).toHaveBeenCalledWith(
      "agent-1",
      "MEMORY.md",
      "company-1",
    );
  });
});
