import assert from 'node:assert/strict';
import { locateAnchorInPages } from './drawerAnchorLocator.js';
import { buildFormattedPageBlocks } from './judgmentTextFormatter.js';

const sampleRaw =
  '# MANEKA GANDHI\n\nv.\n\n# UNION OF INDIA\n\nB\n\nc\n\nE\n\nF\n\nG\n\nH\n\n## A\n\n' +
  '### Final Conclusions\n\n' +
  '2. Section 10(3)(c) is violative of fundamental rights guaranteed under Articles 14, 19(1)(a) and 21.\n';

// 1. Strips "#" headings, collapses blank lines, and suppresses standalone S.C.R. margin letters
const cleanBlocks = buildFormattedPageBlocks(sampleRaw, null);
assert.equal(cleanBlocks[0].type, 'h1');
assert.equal(cleanBlocks[0].text, 'MANEKA GANDHI');
assert.equal(cleanBlocks[1].type, 'p');
assert.equal(cleanBlocks[1].text, 'v.');
assert.equal(cleanBlocks[2].type, 'h1');
assert.equal(cleanBlocks[2].text, 'UNION OF INDIA');
assert.equal(cleanBlocks[3].type, 'h3');
assert.equal(cleanBlocks[3].text, 'Final Conclusions');
assert.equal(cleanBlocks.some((b) => /^[A-Ha-h]$/.test(b.text)), false, 'Margin letters must be omitted');

// 2. Highlight offsets from drawerAnchorLocator align cleanly after prefix stripping
const pages = [{ pageNumber: 1, pageMarkdown: sampleRaw }];
const match = locateAnchorInPages(
  pages,
  'Section 10(3)(c) is violative of fundamental rights',
  null
);
assert.ok(match, 'Should locate anchor in formatted raw page');
const hlBlocks = buildFormattedPageBlocks(sampleRaw, {
  startOffset: match.startOffset,
  endOffset: match.endOffset,
});
const markedBlock = hlBlocks.find((b) => b.hlStart !== null);
assert.ok(markedBlock, 'Formatted block must carry mapped highlight slice');
const highlightedSlice = markedBlock.text.slice(markedBlock.hlStart, markedBlock.hlEnd);
assert.equal(highlightedSlice, 'Section 10(3)(c) is violative of fundamental rights');

// 3. Heading highlight preserves exact slice after stripping "## "
const headingMatch = locateAnchorInPages(pages, 'UNION OF INDIA', null);
assert.ok(headingMatch);
const headingBlocks = buildFormattedPageBlocks(sampleRaw, headingMatch);
const hlHeading = headingBlocks.find((b) => b.hlStart !== null);
assert.equal(hlHeading.type, 'h1');
assert.equal(hlHeading.text.slice(hlHeading.hlStart, hlHeading.hlEnd), 'UNION OF INDIA');

console.log('judgmentTextFormatter tests passed (3/3).');

