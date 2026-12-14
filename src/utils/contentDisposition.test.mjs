import assert from 'node:assert/strict';
import { parseContentDispositionFilename, sanitizeFilename } from './contentDisposition.js';

// Backend shape: attachment; filename="<safeFilename>"
assert.equal(
    parseContentDispositionFilename('attachment; filename="Bail_Application_v3.docx"'),
    'Bail_Application_v3.docx'
);
assert.equal(parseContentDispositionFilename('attachment; filename=Legal_Brief.docx'), 'Legal_Brief.docx');
assert.equal(
    parseContentDispositionFilename("attachment; filename=\"fallback.pdf\"; filename*=UTF-8''Writ%20Petition%20%E2%80%93%20v2.pdf"),
    'Writ Petition – v2.pdf'
);
assert.equal(parseContentDispositionFilename('attachment; filename="../../etc/passwd"'), 'passwd');
assert.equal(parseContentDispositionFilename('attachment; filename="a:b?.pdf"'), 'a_b_.pdf');
assert.equal(parseContentDispositionFilename('attachment'), null);
assert.equal(parseContentDispositionFilename(null), null);
assert.equal(parseContentDispositionFilename(''), null);
assert.equal(sanitizeFilename('..'), null);

console.log('contentDisposition tests passed');
