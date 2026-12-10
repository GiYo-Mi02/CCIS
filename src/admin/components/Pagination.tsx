import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

const cell = 'grid size-11 place-items-center rounded-lg text-sm font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-40 md:size-9';

/** First, last and the pages around the current one; null marks a gap. */
function pageNumbers(current: number, total: number): (number | null)[] {
  const shown = [1, current - 1, current, current + 1, total].filter(page => page >= 1 && page <= total);
  const unique = [...new Set(shown)].sort((a, b) => a - b);
  return unique.flatMap((page, index) => {
    const gap = page - (unique[index - 1] ?? page);
    return gap === 2 ? [page - 1, page] : gap > 2 ? [null, page] : [page];
  });
}

export default function Pagination({ currentPage, totalPages, onPageChange }: PaginationProps) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-center gap-1">
      <button type="button" onClick={() => onPageChange(currentPage - 1)} disabled={currentPage === 1} aria-label="Previous page" className={`${cell} text-ink hover:bg-forest/8`}>
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <span className="px-2 text-sm text-ink sm:hidden">Page {currentPage} of {totalPages}</span>
      {pageNumbers(currentPage, totalPages).map((page, index) => page === null
        ? <span key={`gap-${index}`} aria-hidden="true" className="hidden w-6 text-center text-ink-soft sm:block">…</span>
        : (
          <button
            key={page}
            type="button"
            onClick={() => onPageChange(page)}
            aria-label={`Page ${page}`}
            aria-current={page === currentPage ? 'page' : undefined}
            className={`${cell} hidden! sm:grid! ${page === currentPage ? 'bg-forest text-white' : 'text-ink hover:bg-forest/8'}`}
          >
            {page}
          </button>
        ))}
      <button type="button" onClick={() => onPageChange(currentPage + 1)} disabled={currentPage === totalPages} aria-label="Next page" className={`${cell} text-ink hover:bg-forest/8`}>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </nav>
  );
}
