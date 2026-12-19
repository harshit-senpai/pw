"use client";

import { useId, useRef, useState } from "react";
import { ACCEPTED_EXTENSIONS, LIMITS } from "@/lib/constants";
import { isAcceptedFile, mergeSources, type Source } from "@/lib/ingest";
import { TEST_DATA_FILES, TEST_DATA_PATH } from "@/lib/test-data";
import { Button, Card, TextArea, TextInput } from "../ui";
import { useActions, useWorkspace } from "../WorkspaceProvider";

const ACCEPT = ACCEPTED_EXTENSIONS.map((ext) => `.${ext}`).join(",");
const ACCEPT_LABEL = ACCEPTED_EXTENSIONS.map((ext) => `.${ext}`).join(" ");

/** Upload and paste. Typing here re-renders only this card, not the evidence lists below. */
export function AddSources({ onError, onLoadSample }: { onError: (message: string | null) => void; onLoadSample: () => Promise<void> }) {
  const { state } = useWorkspace();
  const { dispatch } = useActions();
  const [pasteName, setPasteName] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const filesId = useId();

  function add(incoming: Source[], problems: string[] = []) {
    const { sources, errors } = mergeSources(state.sources, incoming);
    if (sources !== state.sources) dispatch({ type: "setSources", sources });
    const all = [...problems, ...errors];
    onError(all.length ? all.join(" ") : null);
  }

  async function readFiles(files: FileList) {
    const problems: string[] = [];
    const readable = Array.from(files).filter((file) => {
      if (!isAcceptedFile(file.name)) {
        problems.push(`"${file.name}" isn't a supported type. Use ${ACCEPT_LABEL}.`);
        return false;
      }
      // A UTF-8 character is at most 4 bytes, so a file this big is certainly over the limit: skip reading it.
      if (file.size > LIMITS.sourceChars * 4) {
        problems.push(`"${file.name}" is too large. Split it or trim it first.`);
        return false;
      }
      return true;
    });
    const drafts = await Promise.all(readable.map(async (file) => ({ name: file.name, content: await file.text() })));
    add(drafts, problems);
  }

  function addPaste() {
    if (!pasteText.trim()) return;
    add([{ name: pasteName.trim() || `pasted-notes-${state.sources.length + 1}.txt`, content: pasteText }]);
    setPasteText("");
    setPasteName("");
  }

  async function sample() {
    setLoadingSample(true);
    try {
      await onLoadSample();
    } catch {
      onError("Could not load the sample year.");
    } finally {
      setLoadingSample(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
      <Card>
        <h3 className="font-semibold">Upload files</h3>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void readFiles(e.dataTransfer.files);
          }}
          className={`mt-3 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${dragging ? "border-accent bg-accent-soft" : "border-line bg-paper/50"}`}
        >
          <p className="text-sm text-muted">Drag files here, or</p>
          <label htmlFor={filesId} className="sr-only">
            Choose files to upload
          </label>
          <input
            ref={fileInput}
            id={filesId}
            type="file"
            multiple
            accept={ACCEPT}
            className="sr-only"
            onChange={(e) => {
              if (e.target.files) void readFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <Button variant="secondary" onClick={() => fileInput.current?.click()} className="mt-2">
            Choose files
          </Button>
          <p className="mt-3 text-xs text-muted">
            {ACCEPT_LABEL} · up to {LIMITS.sources} files
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-5">
          <Button variant="ghost" onClick={sample} busy={loadingSample}>
            Try a sample year
          </Button>
          <span className="text-sm text-muted">A fictional designer&apos;s 2026: journal, calendar, spending and a project log.</span>
        </div>

        <details className="mt-4 rounded-xl border border-line bg-paper/50 px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium text-accent">Download test data: a team&apos;s year</summary>
          <p className="mt-2 text-muted">
            A fictional product team&apos;s 2026 in every format the app reads. Download the files, then add them above.
            The guide says what the analysis should find.
          </p>
          <ul className="mt-2 space-y-1">
            {TEST_DATA_FILES.map((file) => (
              <li key={file.name}>
                <a
                  href={`${TEST_DATA_PATH}/${file.name}`}
                  download
                  className="font-medium text-accent underline underline-offset-2 hover:no-underline"
                >
                  {file.label}
                </a>{" "}
                <span className="text-muted">
                  ({file.name}, {file.format})
                </span>
              </li>
            ))}
          </ul>
        </details>
      </Card>

      <Card>
        <h3 className="font-semibold">Or paste text</h3>
        <TextInput
          label="Name"
          hint="optional"
          value={pasteName}
          onChange={(e) => setPasteName(e.target.value)}
          placeholder="e.g. team-retro-q3.md"
          className="mt-3"
        />
        <TextArea
          label="Notes, retro, or CSV text"
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          rows={6}
          placeholder={"## 2026-03-14\nLong week. Shipped the thing, but..."}
          className="mt-3 [&_textarea]:font-mono"
        />
        <Button variant="secondary" onClick={addPaste} disabled={!pasteText.trim()} className="mt-3">
          Add as a source
        </Button>
      </Card>
    </div>
  );
}
