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

// 4. ParaRef fallback highlights a readable passage (> 25 chars), not just a 4-char marker
const numberedParaPages = [
  {
    pageNumber: 137,
    pageMarkdown:
      '78. The High Court should ordinarily consider all statutory factors before refusing pre-arrest bail.\n\n' +
      '79. Another unrelated paragraph starts here.\n',
  },
  {
    pageNumber: 140,
    pageMarkdown:
      'Certain decisions (including K.L. Verma,Nirmal Jeet Kaur) which state that such restrictive conditions apply must be read accordingly.\n',
  },
];

const paraHit = locateAnchorInPages(
  samplePages,
  'quote not present anywhere in document',
  'Para 78(j)'
);
assert.ok(paraHit, 'Should fall back to paraRef');
assert.equal(paraHit.pageNumber, 2);
assert.equal(paraHit.matchedBy, 'PARA_REF');
assert.ok(paraHit.endOffset - paraHit.startOffset > 25, 'PARA_REF span should cover readable passage');

const numberedParaHit = locateAnchorInPages(
  numberedParaPages,
  'quote not present anywhere in document',
  'Para 78(j)'
);
assert.ok(numberedParaHit, 'Should match numbered paragraph fallback');
assert.equal(numberedParaHit.pageNumber, 137);
assert.equal(numberedParaHit.matchedBy, 'PARA_REF');
assert.ok(
  numberedParaHit.endOffset - numberedParaHit.startOffset > 25,
  'Numbered PARA_REF span should expand past bare "78. " marker'
);

// 5. Parenthetical multi-case quote matches true Page 140 via 28-char ANCHOR fallback (not early Page 137 PARA_REF)
const multiCaseHit = locateAnchorInPages(
  numberedParaPages,
  'including K.L. Verma) which state that such restrictive conditions',
  'Para 78(j)'
);
assert.ok(multiCaseHit, 'Should match parenthetical multi-case edit via shorter ANCHOR window');
assert.equal(multiCaseHit.pageNumber, 140);
assert.equal(multiCaseHit.matchedBy, 'ANCHOR');

// 6. No match -> null
const noHit = locateAnchorInPages(samplePages, 'completely nonexistent text', 'Para 999');
assert.equal(noHit, null);

console.log('drawerAnchorLocator tests passed (7/7).');
