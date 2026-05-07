// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { ProjectMemoryTab } from "./ProjectMemoryTab";

const mockProjectsApi = vi.hoisted(() => ({
  memory: vi.fn(),
  memoryFile: vi.fn(),
}));

vi.mock("../api/projects", () => ({
  projectsApi: mockProjectsApi,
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

function buildManifest(files: string[], rootPresent = true) {
  return {
    projectId: "project-1",
    companyId: "company-1",
    resolvedCwd: rootPresent ? "/Users/example/work" : null,
    slug: rootPresent ? "Users-example-work" : null,
    root: rootPresent ? "/Users/example/.claude/projects/Users-example-work/memory" : null,
    exists: rootPresent && files.length > 0,
    files: files.map((path) => ({ path, size: 100, mtime: "2026-05-07T00:00:00.000Z" })),
  };
}

function newQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

describe("ProjectMemoryTab", () => {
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

  it("renders an empty state when the manifest reports no files", async () => {
    mockProjectsApi.memory.mockResolvedValue(buildManifest([]));

    await act(async () => {
      root.render(
        <QueryClientProvider client={newQueryClient()}>
          <ProjectMemoryTab projectId="project-1" companyId="company-1" />
        </QueryClientProvider>,
      );
    });
    await waitFor(() => {
      expect(container.querySelector('[data-testid="memory-empty-state"]')).not.toBeNull();
    });
    expect(mockProjectsApi.memory).toHaveBeenCalledWith("project-1", "company-1");
    expect(mockProjectsApi.memoryFile).not.toHaveBeenCalled();
  });

  it("groups MEMORY.md at the top under an Index header and lists other files alphabetically", async () => {
    mockProjectsApi.memory.mockResolvedValue(
      buildManifest(["other.md", "MEMORY.md", "alpha.md"]),
    );

    await act(async () => {
      root.render(
        <QueryClientProvider client={newQueryClient()}>
          <ProjectMemoryTab projectId="project-1" companyId="company-1" />
        </QueryClientProvider>,
      );
    });
    await waitFor(() => {
      expect(container.querySelector('[data-testid="memory-tab"]')).not.toBeNull();
    });

    const text = container.textContent ?? "";
    const indexIndex = text.indexOf("Index");
    const filesIndex = text.indexOf("Files");
    expect(indexIndex).toBeGreaterThan(-1);
    expect(filesIndex).toBeGreaterThan(indexIndex);
    expect(text.indexOf("MEMORY.md")).toBeGreaterThan(-1);
    expect(text.indexOf("MEMORY.md")).toBeLessThan(filesIndex);

    const fileButtons = [...container.querySelectorAll("button")]
      .map((button) => button.textContent?.trim())
      .filter((label): label is string => Boolean(label));
    const otherFiles = fileButtons.filter((label) => label === "alpha.md" || label === "other.md");
    expect(otherFiles).toEqual(["alpha.md", "other.md"]);
  });

  it("renders an error state when the memory manifest fetch fails", async () => {
    mockProjectsApi.memory.mockRejectedValue(new ApiError("not allowed", 403, null));

    await act(async () => {
      root.render(
        <QueryClientProvider client={newQueryClient()}>
          <ProjectMemoryTab projectId="project-1" companyId="company-1" />
        </QueryClientProvider>,
      );
    });
    await waitFor(() => {
      const alert = container.querySelector('[role="alert"]');
      expect(alert).not.toBeNull();
      expect(alert?.textContent).toContain("Could not load project memory.");
      expect(alert?.textContent).toContain("not allowed");
    });
  });

  it("fetches selected files via the memoryFile route using the manifest's relative path", async () => {
    mockProjectsApi.memory.mockResolvedValue(
      buildManifest(["MEMORY.md", "da_worker_repos.md"]),
    );
    mockProjectsApi.memoryFile.mockResolvedValue({
      path: "da_worker_repos.md",
      size: 42,
      mtime: "2026-05-07T00:00:00.000Z",
      content: "# repos",
    });

    await act(async () => {
      root.render(
        <QueryClientProvider client={newQueryClient()}>
          <ProjectMemoryTab projectId="project-1" companyId="company-1" />
        </QueryClientProvider>,
      );
    });
    await waitFor(() => {
      expect(container.querySelector('[data-testid="memory-tab"]')).not.toBeNull();
    });

    const fileButton = [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.trim() === "da_worker_repos.md");
    expect(fileButton).toBeTruthy();

    await act(async () => {
      fileButton!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await waitFor(() => {
      expect(container.querySelector('[data-testid="markdown-body"]')).not.toBeNull();
    });

    expect(mockProjectsApi.memoryFile).toHaveBeenCalledWith(
      "project-1",
      "da_worker_repos.md",
      "company-1",
    );
    expect(mockProjectsApi.memoryFile).toHaveBeenCalledTimes(1);
  });
});
