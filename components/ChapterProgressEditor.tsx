"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { MinusIcon, PlusIcon } from "@/components/Icons";
import { ProgressTrack, progressShare } from "@/components/library/ChapterStep";
import { updateManga } from "@/lib/api-client";
import { COUNT, ICON_BUTTON, INPUT, LABEL, cn } from "@/lib/ui";
import { MAX_CHAPTERS_READ } from "@/lib/validation";

const SAVE_FAILED = "Couldn’t save your progress. Try again.";
const STEP_BUTTON = cn(ICON_BUTTON, "border-hairline bg-ink hover:border-hairline-strong");

export default function ChapterProgressEditor({
  mangaId,
  chaptersRead,
  totalChapters,
}: {
  mangaId: number;
  chaptersRead: number;
  totalChapters: number | null;
}) {
  const router = useRouter();
  const inputId = useId();
  const [count, setCount] = useState(chaptersRead);
  // Text being typed; null while the field simply mirrors `count`.
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(patch: { chaptersRead: number } | { chaptersReadDelta: number }, undo: () => void) {
    setError(null);
    try {
      await updateManga(mangaId, patch);
      router.refresh();
    } catch {
      undo();
      setError(SAVE_FAILED);
    }
  }

  function step(delta: number) {
    if (count + delta < 0) return;
    setDraft(null);
    setCount((c) => c + delta);
    // Atomic server-side step, so quick repeated taps all count.
    void save({ chaptersReadDelta: delta }, () => setCount((c) => c - delta));
  }

  function commitDraft() {
    if (draft === null) return;
    const value = draft.trim();
    setDraft(null);
    // Anything that isn't a whole number in range just restores the saved count.
    if (!/^\d+$/.test(value) || Number(value) > MAX_CHAPTERS_READ) return;
    const next = Number(value);
    if (next === count) return;
    const previous = count;
    setCount(next);
    void save({ chaptersRead: next }, () => setCount(previous));
  }

  return (
    <div>
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <label htmlFor={inputId} className={LABEL}>
          Chapters read
        </label>
        {totalChapters ? (
          <span className={cn(COUNT, "text-slate")}>{`${count} / ${totalChapters}`}</span>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={count === 0}
          aria-label="One chapter fewer"
          className={STEP_BUTTON}
        >
          <MinusIcon />
        </button>
        <div className="w-24">
          <input
            id={inputId}
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_CHAPTERS_READ}
            step={1}
            value={draft ?? String(count)}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitDraft();
              } else if (e.key === "Escape") {
                setDraft(null);
              }
            }}
            className={cn(INPUT, "h-9 text-center font-mono tabular-nums")}
          />
        </div>
        <button type="button" onClick={() => step(1)} aria-label="One more chapter read" className={STEP_BUTTON}>
          <PlusIcon />
        </button>
      </div>
      {totalChapters ? <ProgressTrack share={progressShare(count, totalChapters)} className="mt-3 rounded-full" /> : null}
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
