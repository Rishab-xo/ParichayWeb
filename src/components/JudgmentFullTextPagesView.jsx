import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Info, X } from 'lucide-react';
import { locateAnchorInPages } from '../utils/drawerAnchorLocator';
import { buildFormattedPageBlocks } from '../utils/judgmentTextFormatter';

/**
 * Renders DrawerPage[] full text with cleaned S.C.R. OCR typography, page quick-jump,
 * and offset-safe anchor/paragraph highlighting shared across Reader Page and Studio Drawer.
 */
export const JudgmentFullTextPagesView = ({
  fullTextPages,
  pendingAnchor,
  emptyMessage = 'Full-text reading drawer is not available for this record.',
}) => {
  const [dismissedForAnchor, setDismissedForAnchor] = useState(null);
  const [jumpDraft, setJumpDraft] = useState(null);
  const highlightRef = useRef(null);
  const firstPageRef = useRef(null);
  const pageRefs = useRef(new Map());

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

  const jumpInput =
    jumpDraft &&
    jumpDraft.pages === fullTextPages &&
    jumpDraft.anchor === anchorMatch
      ? jumpDraft.value
      : String(anchorMatch?.pageNumber || 1);

  useEffect(() => {
    if (anchorMatch && highlightRef.current) {
      highlightRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (hasAnchorRequest && !anchorMatch && firstPageRef.current) {
      firstPageRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [anchorMatch, hasAnchorRequest, fullTextPages]);

  const handleJumpToPage = (e) => {
    e.preventDefault();
    if (!fullTextPages?.length) return;
    const requested = parseInt(jumpInput, 10);
    if (Number.isNaN(requested)) return;
    const clamped = Math.max(1, Math.min(fullTextPages.length, requested));
    setJumpDraft({ pages: fullTextPages, anchor: anchorMatch, value: String(clamped) });
    const targetNode = pageRefs.current.get(clamped) || pageRefs.current.get(fullTextPages[clamped - 1]?.pageNumber);
    if (targetNode) {
      targetNode.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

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
      {fullTextPages.length > 3 && (
        <form className="judgment-page-jump-bar" onSubmit={handleJumpToPage}>
          <span className="judgment-page-jump-meta">
            Showing {fullTextPages.length} Pages
          </span>
          <div className="judgment-page-jump-controls">
            <label htmlFor="judgment-page-jump-input">Go to page</label>
            <input
              id="judgment-page-jump-input"
              type="number"
              min={1}
              max={fullTextPages.length}
              value={jumpInput}
              onChange={(e) =>
                setJumpDraft({
                  pages: fullTextPages,
                  anchor: anchorMatch,
                  value: e.target.value,
                })
              }
              className="judgment-page-jump-input"
            />
            <span className="judgment-page-jump-of">of {fullTextPages.length}</span>
            <button type="submit" className="judgment-page-jump-btn">
              Go
            </button>
          </div>
        </form>
      )}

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

        const matchRange =
          isMatchedPage &&
          anchorMatch.startOffset >= 0 &&
          anchorMatch.endOffset <= text.length &&
          anchorMatch.startOffset < anchorMatch.endOffset
            ? { startOffset: anchorMatch.startOffset, endOffset: anchorMatch.endOffset }
            : null;

        const blocks = buildFormattedPageBlocks(text, matchRange);
        const firstHighlightedIdx = blocks.findIndex(
          (b) => b.hlStart !== null && b.hlEnd !== null && b.hlEnd > b.hlStart
        );

        return (
          <div
            key={page.pageNumber}
            id={`judgment-page-${page.pageNumber}`}
            ref={(el) => {
              if (index === 0) firstPageRef.current = el;
              if (el) {
                pageRefs.current.set(page.pageNumber, el);
              } else {
                pageRefs.current.delete(page.pageNumber);
              }
            }}
            className="drawer-page-sheet"
          >
            <span className="sheet-page-num">
              Page {page.pageNumber} of {fullTextPages.length}
            </span>
            <div className="sheet-prose">
              {blocks.map((block, blockIdx) => {
                let inner = block.text;
                if (block.hlStart !== null && block.hlEnd !== null && block.hlEnd > block.hlStart) {
                  const before = block.text.slice(0, block.hlStart);
                  const marked = block.text.slice(block.hlStart, block.hlEnd);
                  const after = block.text.slice(block.hlEnd);
                  const attachRef = blockIdx === firstHighlightedIdx;
                  inner = (
                    <>
                      {before}
                      <mark
                        ref={attachRef ? highlightRef : undefined}
                        className="drawer-anchor-highlight"
                      >
                        {marked}
                      </mark>
                      {after}
                    </>
                  );
                }

                if (block.type === 'h1') {
                  return (
                    <h2 key={block.key} className="sheet-heading sheet-h1">
                      {inner}
                    </h2>
                  );
                }
                if (block.type === 'h2') {
                  return (
                    <h3 key={block.key} className="sheet-heading sheet-h2">
                      {inner}
                    </h3>
                  );
                }
                if (block.type === 'h3') {
                  return (
                    <h4 key={block.key} className="sheet-heading sheet-h3">
                      {inner}
                    </h4>
                  );
                }
                return (
                  <p key={block.key} className="sheet-para">
                    {inner}
                  </p>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default JudgmentFullTextPagesView;
