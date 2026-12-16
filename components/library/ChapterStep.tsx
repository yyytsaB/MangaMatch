import { PlusIcon } from "@/components/Icons";
import type { SavedManga } from "@/lib/types";
import { COUNT, buttonClass, cn } from "@/lib/ui";

/** "Ch. 12 / 100" — chapters read, against the total when it's known. */
export function chapterProgressLabel(manga: Pick<SavedManga, "chaptersRead" | "chapters">): string {
  const read = manga.chaptersRead ?? 0;
  return manga.chapters ? `Ch. ${read} / ${manga.chapters}` : `Ch. ${read}`;
}

/** Share of a series read (0–1), or null when the chapter count is unknown. */
export function progressShare(read: number, total: number | null | undefined): number | null {
  return total ? Math.min(1, Math.max(0, read / total)) : null;
}

/** Hairline track that fills with the reading tint (transform-only motion). */
export function ProgressTrack({ share, className }: { share: number | null; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("h-0.5 overflow-hidden bg-hairline", className)}>
      {share !== null && (
        <div
          className="h-full origin-left bg-reading transition-transform duration-200 ease-snap"
          style={{ transform: `scaleX(${share})` }}
        />
      )}
    </div>
  );
}

/** Progress readout plus a quick +1, for titles marked as reading. */
export default function ChapterStep({
  manga,
  onStep,
  className,
}: {
  manga: SavedManga;
  onStep: (manga: SavedManga) => void;
  className?: string;
}) {
  const next = (manga.chaptersRead ?? 0) + 1;
  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      <span aria-live="polite" className={cn(COUNT, "truncate text-slate")}>
        {chapterProgressLabel(manga)}
      </span>
      <button
        type="button"
        onClick={() => onStep(manga)}
        aria-label={`Mark chapter ${next} of ${manga.title} as read`}
        className={cn(buttonClass("secondary", "sm"), "h-7 gap-1 px-2.5 font-mono text-[11px] tabular-nums")}
      >
        <PlusIcon size={12} />1
      </button>
    </div>
  );
}
