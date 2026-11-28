/**
 * Pure, zero-dependency OCR-resilient anchor locator for judgment DrawerPage[] markdown text.
 * Maps alphanumeric-normalized substring matches back to raw character offsets in pageMarkdown.
 */

/**
 * Normalizes text to lowercase ASCII alphanumeric [a-z0-9] while building
 * an index map from each normalized character back to its raw string index.
 */
function buildNormalizedIndex(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    return { normalized: '', rawIndices: [] };
  }

  let normalized = '';
  const rawIndices = [];

  for (let i = 0; i < rawText.length; i += 1) {
    const lower = rawText[i].toLowerCase();
    const code = lower.charCodeAt(0);
    const isAlnum = (code >= 97 && code <= 122) || (code >= 48 && code <= 57);
    if (isAlnum) {
      normalized += lower;
      rawIndices.push(i);
    }
  }

  return { normalized, rawIndices };
}

function normalizeQuery(text) {
  return buildNormalizedIndex(text).normalized;
}

function findNormalizedNeedleInPages(indexedPages, needleNorm, matchedBy) {
  if (!needleNorm || needleNorm.length < 4) {
    return null;
  }

  for (const entry of indexedPages) {
    const hitIdx = entry.normalized.indexOf(needleNorm);
    if (hitIdx !== -1) {
      const startOffset = entry.rawIndices[hitIdx];
      const lastRawIdx = entry.rawIndices[hitIdx + needleNorm.length - 1];
      return {
        pageNumber: entry.pageNumber,
        startOffset,
        endOffset: lastRawIdx + 1,
        matchedBy,
      };
    }
  }

  return null;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function expandParaSpanEnd(rawText, startOffset, initialEndOffset, maxChars = 220) {
  if (!rawText || typeof rawText !== 'string') {
    return initialEndOffset;
  }
  const safeStart = Math.max(0, startOffset);
  const safeMinEnd = Math.max(safeStart, initialEndOffset);
  const hardCap = Math.min(rawText.length, safeStart + maxChars);
  if (safeMinEnd >= hardCap) {
    return safeMinEnd;
  }

  let limit = hardCap;
  const lookahead = rawText.slice(safeMinEnd, hardCap);
  const paraBreak = /\r?\n\s*(?:\r?\n|\[\d+\]|\d+\s*[.):-])/.exec(lookahead);
  if (paraBreak && paraBreak.index >= 0) {
    limit = safeMinEnd + paraBreak.index;
  }

  // Prefer snapping cleanly at a word boundary when capped mid-paragraph
  if (limit === hardCap && hardCap < rawText.length && !/\s/.test(rawText[hardCap])) {
    const slice = rawText.slice(safeMinEnd, limit);
    const lastSpace = slice.search(/\s+\S*$/);
    if (lastSpace > 24) {
      limit = safeMinEnd + lastSpace;
    }
  }

  while (limit > safeMinEnd && /\s/.test(rawText[limit - 1])) {
    limit -= 1;
  }
  return Math.max(safeMinEnd, limit);
}

function findParaRefInPages(fullTextPages, indexedPages, paraRef) {
  if (!paraRef || typeof paraRef !== 'string') {
    return null;
  }

  const trimmed = paraRef.trim();
  if (!trimmed) {
    return null;
  }

  // 1. Direct normalized text match (handles e.g. "Final Conclusions (12)" or "Para 78(j)")
  const normPara = normalizeQuery(trimmed);
  if (normPara.length >= 6) {
    const directHit = findNormalizedNeedleInPages(indexedPages, normPara, 'PARA_REF');
    if (directHit) {
      const pageObj = fullTextPages.find((p) => p?.pageNumber === directHit.pageNumber);
      return {
        ...directHit,
        endOffset: expandParaSpanEnd(pageObj?.pageMarkdown, directHit.startOffset, directHit.endOffset),
      };
    }
  }

  // 2. Paragraph number regex fallback (e.g. "Para 78(j)", "Paragraph 12", "78")
  const numMatch = trimmed.match(/(\d+)(?:\s*\(\s*([a-z0-9]+)\s*\))?/i);
  if (!numMatch) {
    return null;
  }

  const num = numMatch[1];
  const sub = numMatch[2];
  const patterns = [];

  if (sub) {
    patterns.push(
      new RegExp(`\\b(?:para(?:graph)?\\.?\\s*)?${escapeRegex(num)}\\s*\\(\\s*${escapeRegex(sub)}\\s*\\)`, 'i')
    );
  }
  patterns.push(new RegExp(`\\bpara(?:graph)?\\.?\\s*${escapeRegex(num)}\\b`, 'i'));
  patterns.push(new RegExp(`(?:^|\\n)\\s*(?:\\[)?${escapeRegex(num)}(?:\\])?\\s*[.):-]`, 'm'));

  for (const regex of patterns) {
    for (const page of fullTextPages) {
      const text = page?.pageMarkdown || '';
      const match = regex.exec(text);
      if (match) {
        const leadingNewline = match[0].startsWith('\n') ? 1 : 0;
        const startOffset = match.index + leadingNewline;
        const initialEnd = match.index + match[0].length;
        return {
          pageNumber: page.pageNumber,
          startOffset,
          endOffset: expandParaSpanEnd(text, startOffset, initialEnd),
          matchedBy: 'PARA_REF',
        };
      }
    }
  }

  return null;
}

/**
 * Locates an anchor quote or paragraph reference inside DrawerPage[].
 *
 * @param {Array<{ pageNumber: number, pageMarkdown: string }>} fullTextPages
 * @param {string|null|undefined} anchorQuote
 * @param {string|null|undefined} paraRef
 * @returns {{ pageNumber: number, startOffset: number, endOffset: number, matchedBy: 'ANCHOR' | 'PARA_REF' } | null}
 */
export function locateAnchorInPages(fullTextPages, anchorQuote, paraRef) {
  if (!Array.isArray(fullTextPages) || fullTextPages.length === 0) {
    return null;
  }

  const indexedPages = fullTextPages.map((page) => {
    const text = typeof page?.pageMarkdown === 'string' ? page.pageMarkdown : '';
    const { normalized, rawIndices } = buildNormalizedIndex(text);
    return {
      pageNumber: page?.pageNumber,
      normalized,
      rawIndices,
    };
  });

  const normAnchor = normalizeQuery(anchorQuote);
  if (normAnchor.length >= 6) {
    const exactHit = findNormalizedNeedleInPages(indexedPages, normAnchor, 'ANCHOR');
    if (exactHit) {
      return exactHit;
    }

    // Fallback for long quotes, page breaks, or parenthetical multi-case edits
    const fallbackWindows = [];
    if (normAnchor.length > 24) {
      fallbackWindows.push(normAnchor.slice(0, Math.min(48, normAnchor.length)));
    }
    if (normAnchor.length > 48) {
      fallbackWindows.push(normAnchor.slice(normAnchor.length - 48));
    }
    if (normAnchor.length > 36) {
      fallbackWindows.push(normAnchor.slice(normAnchor.length - 28));
      fallbackWindows.push(normAnchor.slice(0, 28));
    }

    for (const needle of fallbackWindows) {
      if (needle.length >= 24) {
        const windowHit = findNormalizedNeedleInPages(indexedPages, needle, 'ANCHOR');
        if (windowHit) {
          return windowHit;
        }
      }
    }
  }

  return findParaRefInPages(fullTextPages, indexedPages, paraRef);
}
