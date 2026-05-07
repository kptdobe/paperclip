import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Folder, FileText, Loader2 } from "lucide-react";
import { ApiError } from "../api/client";
import { projectsApi, type ProjectMemoryFile } from "../api/projects";
import { queryKeys } from "../lib/queryKeys";
import { MarkdownBody } from "./MarkdownBody";

interface ProjectMemoryTabProps {
  projectId: string;
  companyId?: string;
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

function partitionMemoryFiles(files: ProjectMemoryFile[]): { index: ProjectMemoryFile | null; rest: ProjectMemoryFile[] } {
  let index: ProjectMemoryFile | null = null;
  const rest: ProjectMemoryFile[] = [];
  for (const file of files) {
    if (file.path === "MEMORY.md") {
      index = file;
    } else {
      rest.push(file);
    }
  }
  rest.sort((a, b) => a.path.localeCompare(b.path));
  return { index, rest };
}

export function ProjectMemoryTab({ projectId, companyId }: ProjectMemoryTabProps) {
  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  useEffect(() => {
    setSelectedPath(null);
  }, [projectId]);

  const manifestQuery = useQuery({
    queryKey: queryKeys.projects.memory(projectId),
    queryFn: () => projectsApi.memory(projectId, companyId),
    enabled: Boolean(projectId),
  });

  const manifest = manifestQuery.data;
  const partition = useMemo(() => partitionMemoryFiles(manifest?.files ?? []), [manifest]);
  const totalFiles = (partition.index ? 1 : 0) + partition.rest.length;
  const isEmpty = !manifestQuery.isLoading && !manifestQuery.error && totalFiles === 0;

  const fileQuery = useQuery({
    queryKey: selectedPath ? queryKeys.projects.memoryFile(projectId, selectedPath) : ["projects", "memory", projectId, "file", "__none__"],
    queryFn: () => projectsApi.memoryFile(projectId, selectedPath as string, companyId),
    enabled: Boolean(projectId && selectedPath),
  });

  if (manifestQuery.isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading memory…
      </div>
    );
  }

  if (manifestQuery.error) {
    const error = manifestQuery.error as Error;
    return (
      <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
        <p className="font-medium">Could not load project memory.</p>
        <p className="mt-1 text-destructive/80">{error.message}</p>
      </div>
    );
  }

  if (isEmpty) {
    const reason = manifest?.root
      ? "No agent has written memory entries for this project yet."
      : "This project has no resolvable local folder, so there is no Claude Code memory to read.";
    return (
      <div data-testid="memory-empty-state" className="flex flex-col items-center justify-center py-16 text-center">
        <div className="bg-muted/50 p-4 mb-4 rounded-full">
          <Folder className="h-10 w-10 text-muted-foreground/50" />
        </div>
        <p className="text-sm font-medium">No project memory yet.</p>
        <p className="mt-1 max-w-sm text-xs text-muted-foreground">
          {reason}
          {" "}
          Agents create per-project notes via the
          {" "}
          <code className="rounded bg-muted px-1 py-0.5 text-[11px]">para-memory-files</code>
          {" "}
          skill; entries land under the project's Claude Code memory directory.
        </p>
      </div>
    );
  }

  const detail = fileQuery.data ?? null;
  const fileError = fileQuery.error as Error | null;
  const isFileLoading = Boolean(selectedPath) && fileQuery.isLoading;

  return (
    <div data-testid="memory-tab" className="flex flex-col gap-4 md:flex-row md:items-stretch">
      <aside className="md:w-72 md:shrink-0 md:border-r md:border-border md:pr-3">
        <nav aria-label="Project memory files" className="flex flex-col">
          {partition.index ? (
            <>
              <p className="px-2 pt-3 pb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Index
              </p>
              <FileRow
                label="MEMORY.md"
                isActive={selectedPath === partition.index.path}
                onSelect={() => setSelectedPath(partition.index!.path)}
              />
            </>
          ) : null}

          {partition.rest.length > 0 ? (
            <>
              <p className="px-2 pt-3 pb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Files
              </p>
              {partition.rest.map((file) => (
                <FileRow
                  key={file.path}
                  label={file.path}
                  isActive={selectedPath === file.path}
                  onSelect={() => setSelectedPath(file.path)}
                />
              ))}
            </>
          ) : null}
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
