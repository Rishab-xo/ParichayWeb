/**
 * Parses a download filename from a `Content-Disposition` header value.
 * Supports RFC 5987 `filename*=UTF-8''...`, quoted `filename="..."`, and bare `filename=...`.
 * Returns a filesystem-safe name, or null when none can be derived.
 *
 * @param {string|null|undefined} headerValue
 * @returns {string|null}
 */
export function parseContentDispositionFilename(headerValue) {
    if (!headerValue || typeof headerValue !== 'string') return null;

    let candidate = null;

    const extended = headerValue.match(/filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i);
    if (extended) {
        try {
            candidate = decodeURIComponent(extended[2].trim().replace(/^"|"$/g, ''));
        } catch {
            candidate = null;
        }
    }

    if (!candidate) {
        const quoted = headerValue.match(/filename\s*=\s*"((?:\\.|[^"\\])*)"/i);
        if (quoted) {
            candidate = quoted[1].replace(/\\(.)/g, '$1');
        }
    }

    if (!candidate) {
        const bare = headerValue.match(/filename\s*=\s*([^;]+)/i);
        if (bare) {
            candidate = bare[1].trim();
        }
    }

    return sanitizeFilename(candidate);
}

/**
 * Strips path components and characters that are unsafe in filenames.
 * @param {string|null} name
 * @returns {string|null}
 */
export function sanitizeFilename(name) {
    if (!name || typeof name !== 'string') return null;
    const base = name.split(/[\\/]/).pop() || '';
    // eslint-disable-next-line no-control-regex
    const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').trim();
    if (!cleaned || cleaned === '.' || cleaned === '..') return null;
    return cleaned;
}
