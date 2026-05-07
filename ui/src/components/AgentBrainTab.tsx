import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Brain, BookOpen, FileText, NotebookPen, Loader2 } from "lucide-react";
import { ApiError } from "../api/client";
import { agentsApi, type AgentBrainFile, type AgentBrainManifest, type AgentBrainSection } from "../api/agents";
import { queryKeys } from "../lib/queryKeys";
import { MarkdownBody } from "./MarkdownBody";

interface AgentBrainTabProps {
  agentId: string;
  agentUrlKey?: string | null;
  companyId?: string;
  companyPrefix?: string | null;
}

const PARA_ORDER = ["Projects", "Areas", "Resources", "Archives"] as const;
type ParaFolder = typeof PARA_ORDER[number];
const PARA_FOLDERS = new Set<string>(PARA_ORDER);

function isParaFolder(value: string): value is ParaFolder {
  return PARA_FOLDERS.has(value);
}

function findSection(manifest: AgentBrainManifest | undefined, key: string): AgentBrainSection | null {
  return manifest?.sections.find((section) => section.key === key) ?? null;
}

function buildFetchPath(sectionKey: string, file: AgentBrainFile, isFileSection: boolean): string {
  if (isFileSection) return sectionKey;
  return `${sectionKey}/${file.path}`;
}

function compareFilenameDesc(a: AgentBrainFile, b: AgentBrainFile): number {
  return b.path.localeCompare(a.path);
}

function compareFilenameAsc(a: AgentBrainFile, b: AgentBrainFile): number {
  return a.path.localeCompare(b.path);
}

function groupKnowledgeGraph(files: AgentBrainFile[]): Array<{ folder: string; files: AgentBrainFile[] }> {
  const buckets = new Map<string, AgentBrainFile[]>();
  for (const file of files) {
    const slash = file.path.indexOf("/");
    const head = slash === -1 ? "" : file.path.slice(0, slash);
    const folder = head && isParaFolder(head) ? head : "Other";
    const list = buckets.get(folder) ?? [];
    list.push(file);
    buckets.set(folder, list);
  }
  const orderedKeys: string[] = [];
  for (const folder of PARA_ORDER) {
    if (buckets.has(folder)) orderedKeys.push(folder);
  }
  if (buckets.has("Other")) orderedKeys.push("Other");
  return orderedKeys.map((folder) => ({
    folder,
    files: [...(buckets.get(folder) ?? [])].sort(compareFilenameAsc),
  }));
}

function FileRow({
  label,
  isActive,
  onSelect,
}: {
  label: string;
  isActive: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={
        "w-full text-left px-2 py-1.5 rounded-sm text-xs flex items-center gap-2 hover:bg-accent/50 " +
        (isActive ? "bg-accent text-accent-foreground" : "text-foreground")
      }
    >
      <FileText className="h-3 w-3 shrink-0 text-muted-foreground" />
      <span className="truncate">{label}</span>
    </button>
  );
}

function SectionHeader({
  icon: Icon,
  title,
  count,
  description,
}: {
  icon: typeof FileText;
  title: string;
  count: number;
  description: string;
}) {
  return (
    <div className="px-2 pt-3 pb-1.5">
      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <Icon className="h-3 w-3" />
        <span>{title}</span>
        <span className="text-muted-foreground/70">({count})</span>
      </div>
      <p className="mt-0.5 text-[11px] text-muted-foreground/80">{description}</p>
    </div>
  );
}

export function AgentBrainTab({ agentId, agentUrlKey, companyId, companyPrefix }: AgentBrainTabProps) {
  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  useEffect(() => {
    setSelectedPath(null);
  }, [agentId]);

  const manifestQuery = useQuery({
    queryKey: queryKeys.agents.brain(agentId),
    queryFn: () => agentsApi.brain(agentId, companyId),
    enabled: Boolean(agentId),
  });

  const manifest = manifestQuery.data;

  const tacitSection = findSection(manifest, "MEMORY.md");
  const memorySection = findSection(manifest, "memory");
  const lifeSection = findSection(manifest, "life");

  const tacitFiles = useMemo<AgentBrainFile[]>(
    () => (tacitSection?.exists ? tacitSection.files : []),
    [tacitSection],
  );
  const memoryFiles = useMemo<AgentBrainFile[]>(
    () => (memorySection?.files ? [...memorySection.files].sort(compareFilenameDesc) : []),
    [memorySection],
  );
  const lifeGroups = useMemo(
    () => groupKnowledgeGraph(lifeSection?.files ?? []),
    [lifeSection],
  );

  const totalFiles = tacitFiles.length + memoryFiles.length + (lifeSection?.files.length ?? 0);
  const isEmpty = !manifestQuery.isLoading && !manifestQuery.error && totalFiles === 0;

  const fileQuery = useQuery({
    queryKey: selectedPath ? queryKeys.agents.brainFile(agentId, selectedPath) : ["agents", "brain", agentId, "file", "__none__"],
    queryFn: () => agentsApi.brainFile(agentId, selectedPath as string, companyId),
    enabled: Boolean(agentId && selectedPath),
  });

  const skillsHref = companyPrefix && agentUrlKey ? `/${companyPrefix}/agents/${agentUrlKey}/skills` : null;

  if (manifestQuery.isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading brain…
      </div>
    );
  }

  if (manifestQuery.error) {
    const error = manifestQuery.error as Error;
    return (
      <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
        <p className="font-medium">Could not load this agent's brain.</p>
        <p className="mt-1 text-destructive/80">{error.message}</p>
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div data-testid="brain-empty-state" className="flex flex-col items-center justify-center py-16 text-center">
        <div className="bg-muted/50 p-4 mb-4 rounded-full">
          <Brain className="h-10 w-10 text-muted-foreground/50" />
        </div>
        <p className="text-sm font-medium">No brain entries yet.</p>
        <p className="mt-1 max-w-sm text-xs text-muted-foreground">
          Agents write tacit knowledge, daily notes, and PARA-organized facts using the
          {" "}
          <code className="rounded bg-muted px-1 py-0.5 text-[11px]">para-memory-files</code>
          {" "}
          skill. Files saved under
          {" "}
          <code className="rounded bg-muted px-1 py-0.5 text-[11px]">memory/</code>
          ,
          {" "}
          <code className="rounded bg-muted px-1 py-0.5 text-[11px]">life/</code>
          , and
          {" "}
          <code className="rounded bg-muted px-1 py-0.5 text-[11px]">MEMORY.md</code>
          {" "}
          will appear here.
        </p>
        {skillsHref ? (
          <a className="mt-3 text-xs text-primary underline" href={skillsHref}>
            Verify the skill is enabled →
          </a>
        ) : null}
      </div>
    );
  }

  const detail = fileQuery.data ?? null;
  const fileError = fileQuery.error as Error | null;
  const isFileLoading = Boolean(selectedPath) && fileQuery.isLoading;

  return (
    <div data-testid="brain-tab" className="flex flex-col gap-4 md:flex-row md:items-stretch">
      <aside className="md:w-72 md:shrink-0 md:border-r md:border-border md:pr-3">
        <nav aria-label="Agent brain sections" className="flex flex-col">
          <SectionHeader
            icon={NotebookPen}
            title="Tacit knowledge"
            count={tacitFiles.length}
            description="A short cheatsheet the agent maintains as MEMORY.md."
          />
          {tacitFiles.length === 0 ? (
            <p className="px-2 pb-2 text-[11px] text-muted-foreground/70">No MEMORY.md yet.</p>
          ) : (
            tacitFiles.map((file) => (
              <FileRow
                key={`tacit-${file.path}`}
                label="MEMORY.md"
                isActive={selectedPath === buildFetchPath("MEMORY.md", file, true)}
                onSelect={() => setSelectedPath(buildFetchPath("MEMORY.md", file, true))}
              />
            ))
          )}

          <SectionHeader
            icon={BookOpen}
            title="Daily notes"
            count={memoryFiles.length}
            description="Time-ordered notes from heartbeats. Newest first."
          />
          {memoryFiles.length === 0 ? (
            <p className="px-2 pb-2 text-[11px] text-muted-foreground/70">No daily notes yet.</p>
          ) : (
            memoryFiles.map((file) => (
              <FileRow
                key={`memory-${file.path}`}
                label={file.path}
                isActive={selectedPath === buildFetchPath("memory", file, false)}
                onSelect={() => setSelectedPath(buildFetchPath("memory", file, false))}
              />
            ))
          )}

          <SectionHeader
            icon={Brain}
            title="Knowledge graph"
            count={lifeSection?.files.length ?? 0}
            description="Atomic facts grouped by PARA folder."
          />
          {(lifeSection?.files.length ?? 0) === 0 ? (
            <p className="px-2 pb-2 text-[11px] text-muted-foreground/70">No graph entries yet.</p>
          ) : (
            lifeGroups.map((group) => (
              <div key={group.folder} className="mt-1">
                <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/70">
                  {group.folder}
                </p>
                {group.files.map((file) => (
                  <FileRow
                    key={`life-${file.path}`}
                    label={file.path}
                    isActive={selectedPath === buildFetchPath("life", file, false)}
                    onSelect={() => setSelectedPath(buildFetchPath("life", file, false))}
                  />
                ))}
              </div>
            ))
          )}
        </nav>
      </aside>

      <section className="min-w-0 flex-1">
        {!selectedPath ? (
          <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Select a file to preview.
          </div>
        ) : isFileLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading file…
          </div>
        ) : fileError ? (
          <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
            <p className="font-medium">Could not load this file.</p>
            <p className="mt-1 text-destructive/80">{fileError.message}</p>
            {fileError instanceof ApiError && fileError.status ? (
              <p className="mt-1 text-xs text-destructive/70">HTTP {fileError.status}</p>
            ) : null}
          </div>
        ) : detail ? (
          <article className="space-y-2">
            <header className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted-foreground">
              <code className="font-mono text-[11px]">{detail.path}</code>
              <span>{new Date(detail.mtime).toLocaleString()}</span>
            </header>
            <MarkdownBody className="prose prose-sm max-w-none">{detail.content}</MarkdownBody>
          </article>
        ) : null}
      </section>
    </div>
  );
}
