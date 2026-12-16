"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon } from "@/components/Icons";
import { updateManga } from "@/lib/api-client";
import { COUNT, INPUT, LABEL, buttonClass, cn } from "@/lib/ui";
import { MAX_TEXT_LENGTH } from "@/lib/validation";

type SaveState = "idle" | "saving" | "saved" | "error";

export default function NotesEditor({ mangaId, notes }: { mangaId: number; notes: string | null }) {
  const router = useRouter();
  const fieldId = useId();
  const [saved, setSaved] = useState(notes ?? "");
  const [draft, setDraft] = useState(notes ?? "");
  const [state, setState] = useState<SaveState>("idle");
  const dirty = draft.trim() !== saved.trim();

  async function save() {
    if (!dirty || state === "saving") return;
    setState("saving");
    try {
      await updateManga(mangaId, { notes: draft });
      setSaved(draft.trim());
      setState("saved");
      router.refresh();
    } catch {
      setState("error");
    }
  }

  return (
    <div>
      <label htmlFor={fieldId} className={cn("mb-2.5 block", LABEL)}>
        Your notes
      </label>
      <textarea
        id={fieldId}
        rows={5}
        maxLength={MAX_TEXT_LENGTH}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          if (state !== "saving") setState("idle");
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void save();
          }
        }}
        placeholder="Where you stopped, favourite arcs, who recommended it…"
        className={cn(INPUT, "h-auto min-h-32 resize-y py-2.5 leading-relaxed")}
      />
      <div className="mt-2.5 flex items-center justify-between gap-3">
        <p aria-live="polite" className="min-w-0 text-xs">
          {state === "saved" && (
            <span className="inline-flex items-center gap-1.5 text-completed">
              <CheckIcon size={12} />
              Saved
            </span>
          )}
          {state === "error" && <span className="text-danger">Couldn’t save your notes. Try again.</span>}
        </p>
        <div className="flex shrink-0 items-center gap-3">
          <span className={cn(COUNT, "text-muted")}>{`${draft.length} / ${MAX_TEXT_LENGTH}`}</span>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!dirty || state === "saving"}
            className={buttonClass("primary", "sm")}
          >
            Save notes
          </button>
        </div>
      </div>
    </div>
  );
}
