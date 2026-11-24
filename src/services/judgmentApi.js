/**
 * Client service for Standalone Judgments & Precedents Library:
 * Connects directly to Neon PostgreSQL table 1 (legal_precedent_index)
 * and Cloudflare R2 object storage (.json.gz reading drawers).
 */

const API_BASE_URL = (
    import.meta.env.VITE_API_BASE_URL ||
    (typeof window !== 'undefined' ? '/api/v1.0' : 'http://localhost:8080/api/v1.0')
).replace(/\/+$/, '');

async function fetchJson(endpoint, options = {}) {
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const url = `${API_BASE_URL}${cleanEndpoint}`;

    const res = await fetch(url, {
        headers: {
            'Content-Type': 'application/json',
            ...options.headers,
        },
        ...options,
    });

    if (!res.ok) {
        let msg = `HTTP ${res.status} ${res.statusText}`;
        try {
            const err = await res.json();
            msg = err.message || err.error || JSON.stringify(err);
        } catch {
            const txt = await res.text();
            if (txt) msg = txt;
        }
        throw new Error(msg);
    }

    return await res.json();
}

/**
 * GET /api/v1.0/judgments/topics
 * Returns list of topics with live total judgment counts and Supreme Court counts.
 */
export async function getJudgmentTopics() {
    return fetchJson('/judgments/topics');
}

/**
 * GET /api/v1.0/judgments/topics/{topicSlug}
 * Returns topic metadata, live issue pill counts, and ranked precedent cards.
 */
export async function getTopicDetail(topicSlug, { issue = '', court = '', q = '', limit = 25 } = {}) {
    const params = new URLSearchParams();
    if (issue && issue !== 'all') params.append('issue', issue);
    if (court) params.append('court', court);
    if (q) params.append('q', q);
    if (limit) params.append('limit', String(limit));

    const qs = params.toString() ? `?${params.toString()}` : '';
    return fetchJson(`/judgments/topics/${encodeURIComponent(topicSlug)}${qs}`);
}

/**
 * GET /api/v1.0/judgments/search
 * Smart hybrid search over 35,415 Supreme Court cases using weighted tsvector & statutory twin tuples.
 */
export async function searchJudgments({ q = '', domain = '', court = '', topic = '', issue = '', limit = 25 } = {}) {
    const params = new URLSearchParams();
    if (q) params.append('q', q);
    if (domain) params.append('domain', domain);
    if (court) params.append('court', court);
    if (topic) params.append('topic', topic);
    if (issue) params.append('issue', issue);
    if (limit) params.append('limit', String(limit));

    const qs = params.toString() ? `?${params.toString()}` : '';
    return fetchJson(`/judgments/search${qs}`);
}

/**
 * GET /api/v1.0/judgments/{authorityId}/drawer
 * Fetches the full In-App Judgment Drawer (IRAC brief + Cloudflare R2 / Neon DrawerPage[]).
 */
export async function getPublicAuthorityDrawer(authorityId) {
    return fetchJson(`/judgments/${encodeURIComponent(authorityId)}/drawer`);
}
