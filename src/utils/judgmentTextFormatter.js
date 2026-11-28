/**
 * Pure, offset-safe formatter for raw R2/OCR judgment pageMarkdown.
 * Cleans up blank vertical gaps, literal Markdown "#" headings, and standalone e-SCR margin
 * letters (A-H) while preserving exact character-offset highlighting from drawerAnchorLocator.
 */

const SCR_MARGIN_LETTER_RE = /^(?:#{1,3}\s*)?[A-Ha-h]$/;
const HEADING_PREFIX_RE = /^(\s*(#{1,3})\s+)(.+)$/;

/**
 * Converts a page's raw pageMarkdown + optional highlight range into structured visual blocks
 * with highlight offsets mapped relative to each block's visible text.
 *
 * @param {string} rawText
 * @param {{ startOffset: number, endOffset: number } | null} matchRange
 * @returns {Array<{
 *   key: string,
 *   type: 'h1' | 'h2' | 'h3' | 'p',
 *   text: string,
 *   hlStart: number | null,
 *   hlEnd: number | null
 * }>}
 */
export function buildFormattedPageBlocks(rawText, matchRange = null) {
  if (!rawText || typeof rawText !== 'string') {
    return [];
  }

  const lines = rawText.split('\n');
  const blocks = [];
  let cursor = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const lineStart = cursor;
    const lineEnd = cursor + rawLine.length;
    cursor = lineEnd + 1; // +1 for the split '\n'

    const bodyLen = rawLine.endsWith('\r') ? rawLine.length - 1 : rawLine.length;
    const lineBody = rawLine.slice(0, bodyLen);
    const trimmed = lineBody.trim();

    if (!trimmed) {
      continue;
    }

    const overlapsHighlight =
      matchRange != null &&
      matchRange.startOffset < lineEnd &&
      matchRange.endOffset > lineStart;

    if (!overlapsHighlight && SCR_MARGIN_LETTER_RE.test(trimmed)) {
      continue;
    }

    let type = 'p';
    let leadOffset = 0;
    let displayText = '';

    const hMatch = HEADING_PREFIX_RE.exec(lineBody);
    const canStripHeading =
      Boolean(hMatch) &&
      (!overlapsHighlight || matchRange.startOffset >= lineStart + hMatch[1].length);

    if (canStripHeading) {
      const hashes = hMatch[2].length;
      type = hashes === 1 ? 'h1' : hashes === 2 ? 'h2' : 'h3';
      leadOffset = hMatch[1].length;
      displayText = hMatch[3].trimEnd();
    } else {
      const leadSpace = /^(\s*)/.exec(lineBody);
      leadOffset = leadSpace ? leadSpace[1].length : 0;
      displayText = lineBody.slice(leadOffset).trimEnd();
    }

    if (!displayText) {
      continue;
    }

    const visibleStart = lineStart + leadOffset;
    const visibleEnd = visibleStart + displayText.length;
    let hlStart = null;
    let hlEnd = null;

    if (overlapsHighlight) {
      const clampedStart = Math.max(matchRange.startOffset, visibleStart);
      const clampedEnd = Math.min(matchRange.endOffset, visibleEnd);
      if (clampedEnd > clampedStart) {
        hlStart = clampedStart - visibleStart;
        hlEnd = clampedEnd - visibleStart;
      }
    }

    blocks.push({
      key: `${i}-${lineStart}`,
      type,
      text: displayText,
      hlStart,
      hlEnd,
    });
  }

  return blocks;
}

