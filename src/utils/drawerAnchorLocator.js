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
      return directHit;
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
        return {
          pageNumber: page.pageNumber,
          startOffset: match.index + leadingNewline,
          endOffset: match.index + match[0].length,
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

    // Fallback for long quotes or quotes crossing page boundaries
    if (normAnchor.length > 24) {
      const sliceLen = Math.min(48, normAnchor.length);
      const prefixHit = findNormalizedNeedleInPages(
        indexedPages,
        normAnchor.slice(0, sliceLen),
        'ANCHOR'
      );
      if (prefixHit) {
        return prefixHit;
      }

      if (normAnchor.length > 48) {
        const suffixHit = findNormalizedNeedleInPages(
          indexedPages,
          normAnchor.slice(normAnchor.length - 48),
          'ANCHOR'
        );
        if (suffixHit) {
          return suffixHit;
        }
      }
    }
  }

  return findParaRefInPages(fullTextPages, indexedPages, paraRef);
}
