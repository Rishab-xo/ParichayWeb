import assert from 'node:assert/strict';
import { locateAnchorInPages } from './drawerAnchorLocator.js';

const samplePages = [
  {
    pageNumber: 1,
    pageMarkdown:
      'IN THE SUPREME COURT OF INDIA\n' +
      '12. The power to grant bail is governed by the rule\n' +
      'oflaw and judicial discretion cannot be curtailed.\n',
  },
  {
    pageNumber: 2,
    pageMarkdown:
      'Final Conclusions (12): Directions in Salauddin Abdulsamad Shaikh\n' +
      'limiting the grant of anticipatory bail, to a period of\n' +
      'time are hereby overruled.\n\n' +
      'Para 78(j) Notice including K.L. Verma which state that such restrictive conditions.\n',
  },
];

// 1. Glued OCR match ("oflaw" in pageMarkdown vs "of law" in anchorQuote)
const gluedHit = locateAnchorInPages(
  samplePages,
  'governed by the rule of law and judicial discretion',
  null
);
assert.ok(gluedHit, 'Should match across glued OCR tokens');
assert.equal(gluedHit.pageNumber, 1);
assert.equal(gluedHit.matchedBy, 'ANCHOR');
assert.ok(
  samplePages[0].pageMarkdown
    .slice(gluedHit.startOffset, gluedHit.endOffset)
    .includes('oflaw'),
  'Mapped raw span should cover glued OCR token'
);

// 2. Line-wrapped quote match
const wrappedHit = locateAnchorInPages(
  samplePages,
  'limiting the grant of anticipatory bail, to a period of time are hereby overruled',
  null
);
assert.ok(wrappedHit, 'Should match across line breaks');
assert.equal(wrappedHit.pageNumber, 2);
assert.equal(wrappedHit.matchedBy, 'ANCHOR');

// 3. Fallback prefix match (> 24 normalized chars when tail differs / crosses page break)
const crossPageHit = locateAnchorInPages(
  samplePages,
  'limiting the grant of anticipatory bail to a period of time are hereby overruled and further directions on page three',
  null
);
assert.ok(crossPageHit, 'Should fall back to 48-char prefix match');
assert.equal(crossPageHit.pageNumber, 2);
assert.equal(crossPageHit.matchedBy, 'ANCHOR');

// 4. ParaRef fallback when anchorQuote is missing or unmatched
const paraHit = locateAnchorInPages(
  samplePages,
  'quote not present anywhere in document',
  'Para 78(j)'
);
assert.ok(paraHit, 'Should fall back to paraRef');
assert.equal(paraHit.pageNumber, 2);
assert.equal(paraHit.matchedBy, 'PARA_REF');

// 5. No match -> null
const noHit = locateAnchorInPages(samplePages, 'completely nonexistent text', 'Para 999');
assert.equal(noHit, null);

console.log('drawerAnchorLocator tests passed (5/5).');
