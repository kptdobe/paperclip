// @vitest-environment node

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP_TSX = resolve(HERE, "./App.tsx");
const AGENT_DETAIL_TSX = resolve(HERE, "./pages/AgentDetail.tsx");
const SOURCE = readFileSync(APP_TSX, "utf8");
const AGENT_DETAIL_SOURCE = readFileSync(AGENT_DETAIL_TSX, "utf8");

const PREFIXED_MARKER = "function boardRoutes";

const prefixedBlock = (() => {
  const idx = SOURCE.indexOf(PREFIXED_MARKER);
  if (idx === -1) throw new Error("missing boardRoutes function");
  const end = SOURCE.indexOf("NotFoundPage scope=\"board\"", idx);
  return end === -1 ? SOURCE.slice(idx) : SOURCE.slice(idx, end);
})();

describe("App route table regression (COR-14)", () => {
  it("mounts ProjectDetail for the company-prefixed memory tab", () => {
    // Clicking the Memory tab navigates to /<prefix>/projects/:id/memory. React
    // Router 404'd without this entry even though ProjectDetail already knows
    // how to render the memory tab content.
    expect(prefixedBlock).toMatch(
      /<Route\s+path="projects\/:projectId\/memory"\s+element=\{<ProjectDetail \/>\}\s*\/>/
    );
  });

  it("redirects unprefixed /projects/:id/memory through UnprefixedBoardRedirect", () => {
    expect(SOURCE).toMatch(
      /<Route\s+path="projects\/:projectId\/memory"\s+element=\{<UnprefixedBoardRedirect \/>\}\s*\/>/
    );
  });

  it("keeps the agents/:agentId/:tab catch-all so the brain tab resolves", () => {
    // The brain tab relies on the existing :tab catch-all. Removing it would
    // re-introduce the dead-click symptom from COR-13 (router 1 sends the
    // user straight to the board NotFoundPage).
    expect(prefixedBlock).toMatch(
      /<Route\s+path="agents\/:agentId\/:tab"\s+element=\{<AgentDetail \/>\}\s*\/>/
    );
  });
});

describe("AgentDetail canonical tab regression (COR-14)", () => {
  // Brain tab dead-click root cause: a hardcoded canonicalTab whitelist that
  // omitted "brain" silently collapsed the URL back to "dashboard" via a
  // replace-navigate, making the click look like a no-op. Pin the direct
  // assignment so any future refactor that reintroduces a whitelist trips
  // a test instead of regressing the user-visible behavior.
  it("uses activeView directly as canonicalTab (no whitelist)", () => {
    expect(AGENT_DETAIL_SOURCE).toMatch(
      /const\s+canonicalTab\s*:\s*AgentDetailView\s*=\s*activeView\s*;/
    );
  });

  it("declares brain as a first-class AgentDetailView", () => {
    expect(AGENT_DETAIL_SOURCE).toMatch(
      /type\s+AgentDetailView\s*=\s*[^;]*"brain"/
    );
  });
});
