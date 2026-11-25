import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Info, X } from 'lucide-react';
import { locateAnchorInPages } from '../utils/drawerAnchorLocator';

/**
 * Renders DrawerPage[] full text with OCR-resilient anchor/paragraph jump & highlight.
 * Shared between JudgmentsPage and InspectorRightPane drawers to avoid duplicating
 * highlight splitting, smooth scroll-into-view, and unmatched-quote banner behavior.
 */
export const JudgmentFullTextPagesView = ({
  fullTextPages,
  pendingAnchor,
  emptyMessage = 'Full-text reading drawer is not available for this record.',
}) => {
  const [dismissedForAnchor, setDismissedForAnchor] = useState(null);
  const highlightRef = useRef(null);
  const firstPageRef = useRef(null);

  const hasAnchorRequest = Boolean(
    pendingAnchor && (pendingAnchor.anchorQuote || pendingAnchor.paraRef)
  );

  const anchorMatch = useMemo(() => {
    if (!hasAnchorRequest || !fullTextPages?.length) {
      return null;
    }
    return locateAnchorInPages(
      fullTextPages,
      pendingAnchor.anchorQuote,
      pendingAnchor.paraRef
    );
  }, [hasAnchorRequest, fullTextPages, pendingAnchor]);

  useEffect(() => {
    setDismissedForAnchor(null);
  }, [pendingAnchor]);

  useEffect(() => {
    if (anchorMatch && highlightRef.current) {
      highlightRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (hasAnchorRequest && !anchorMatch && firstPageRef.current) {
      firstPageRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [anchorMatch, hasAnchorRequest, fullTextPages]);

  if (!fullTextPages || fullTextPages.length === 0) {
    return (
      <div className="drawer-loading">
        <FileText size={32} style={{ color: '#94a3b8' }} />
        <p>{emptyMessage}</p>
      </div>
    );
  }

  const showUnmatchedNote =
    hasAnchorRequest &&
    !anchorMatch &&
    dismissedForAnchor !== pendingAnchor;

  return (
    <div className="full-text-pages-view">
      {showUnmatchedNote && (
        <div className="drawer-anchor-miss-banner" role="status">
          <div className="drawer-anchor-miss-text">
            <Info size={14} />
            <span>Could not locate exact quote automatically; showing full text</span>
          </div>
          <button
            type="button"
            className="drawer-anchor-miss-dismiss"
            onClick={() => setDismissedForAnchor(pendingAnchor)}
            aria-label="Dismiss notice"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {fullTextPages.map((page, index) => {
        const text = typeof page.pageMarkdown === 'string' ? page.pageMarkdown : '';
        const isMatchedPage =
          anchorMatch && anchorMatch.pageNumber === page.pageNumber;

        let content = text;
        if (
          isMatchedPage &&
          anchorMatch.startOffset >= 0 &&
          anchorMatch.endOffset <= text.length &&
          anchorMatch.startOffset < anchorMatch.endOffset
        ) {
          const before = text.slice(0, anchorMatch.startOffset);
          const highlighted = text.slice(anchorMatch.startOffset, anchorMatch.endOffset);
          const after = text.slice(anchorMatch.endOffset);
          content = (
            <>
              {before}
              <mark ref={highlightRef} className="drawer-anchor-highlight">
                {highlighted}
              </mark>
              {after}
            </>
          );
        }

        return (
          <div
            key={page.pageNumber}
            ref={index === 0 ? firstPageRef : undefined}
            className="drawer-page-sheet"
          >
            <span className="sheet-page-num">
              Page {page.pageNumber} of {fullTextPages.length}
            </span>
            <pre className="sheet-markdown">{content}</pre>
          </div>
        );
      })}
    </div>
  );
};

export default JudgmentFullTextPagesView;
