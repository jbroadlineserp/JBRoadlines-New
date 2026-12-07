import { ChevronLeft, ChevronRight } from 'lucide-react';

export const getPaginationRange = (current, total) => {
  if (!total || total <= 1) return [];
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, '...', total];
  }
  if (current >= total - 3) {
    return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, '...', current - 1, current, current + 1, '...', total];
};

export default function Pagination({
  currentPage = 1,
  totalPages = 1,
  totalEntries = 0,
  onPageChange,
  entityLabel = 'item(s)',
}) {
  if (totalPages <= 1 && totalEntries <= 0) return null;

  return (
    <div className="space-y-3 pt-3">
      {/* Footer Info */}
      <div className="flex items-center justify-between text-xs text-slate-400 px-1">
        <span>{totalEntries} {entityLabel} found</span>
        {totalPages > 1 && (
          <span>Page {currentPage} of {totalPages}</span>
        )}
      </div>

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => onPageChange && onPageChange(Math.max(1, currentPage - 1))}
            disabled={currentPage <= 1}
            className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition bg-white shadow-sm"
            aria-label="Previous page"
          >
            <ChevronLeft size={14} />
          </button>

          {getPaginationRange(currentPage, totalPages).map((p, idx) => (
            p === '...' ? (
              <span key={`dots-${idx}`} className="w-8 h-8 flex items-center justify-center text-slate-400 text-xs select-none">
                ...
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange && onPageChange(Number(p))}
                className={`w-8 h-8 rounded-lg text-xs font-semibold transition-all ${
                  p === currentPage
                    ? 'bg-brand text-white shadow-sm font-bold'
                    : 'border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 bg-white shadow-sm'
                }`}
              >
                {p}
              </button>
            )
          ))}

          <button
            type="button"
            onClick={() => onPageChange && onPageChange(Math.min(totalPages, currentPage + 1))}
            disabled={currentPage >= totalPages}
            className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition bg-white shadow-sm"
            aria-label="Next page"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
