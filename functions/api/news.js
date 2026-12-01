// Cloudflare Pages Function: same-origin Steam news proxy.
const APP = 2764750;
const NEWS = 'https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/';
const EVENTS = 'https://store.steampowered.com/news/app/2764750/?l=english';

function category(title, type) {
    if (/patch notes|hotfix|bug fixes/i.test(title) || type === 12) return 'Patch Notes';
    if (/development|devlog|dev update|tutorial|roadmap/i.test(title)) return 'Development';
    if (/weekend|community event|holiday/i.test(title)) return 'Events';
    return 'Announcements';
}

async function getJSON(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error('Steam returned ' + response.status);
    return response.json();
}

// Decode the HTML attribute once, then parse its nested JSON.
function extractEvents(html) {
    const match = html.match(/\bdata-initialEvents\s*=\s*"([^"]*)"/i);
    if (!match) throw new Error('Steam initial event data not found');
    const entities = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'" };
    const decoded = match[1].replace(/&(#x[0-9a-f]+|#\d+|quot|amp|lt|gt|apos);/gi, (all, key) => {
        if (key[0] === '#') return String.fromCodePoint(key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1)));
        return entities[key.toLowerCase()] || all;
    });
    const data = JSON.parse(decoded);
    if (!Array.isArray(data.events)) throw new Error('Steam event list missing');
    return data.events;
}

function enrich(event, posts) {
    if (Number(event.appid) !== APP) return;
    const announcement = event.announcement_body || {};
    // The public news API uses different IDs. Match exact headline and post time.
    const matches = [...posts.values()].filter(post =>
        post.title === announcement.headline && Number(post.date) === Number(announcement.posttime));
    if (matches.length !== 1) return;
    const post = matches[0];
    let meta;
    try { meta = JSON.parse(event.jsondata || '{}'); } catch { return; }
    const hash = meta?.localized_capsule_image?.find(Boolean) || meta?.localized_title_image?.find(Boolean);
    if (typeof hash === 'string' && /^[a-f0-9]+\.(jpg|jpeg|png|webp|gif)$/i.test(hash)) {
        post.cover = `https://clan.fastly.steamstatic.com/images/44830744/${hash}`;
    }
    post.enriched = true;
}

export async function onRequestGet({ request, waitUntil }) {
    const cache = caches.default;
    const key = new Request(new URL('/api/news?revision=media5', request.url));
    const cached = await cache.match(key);
    if (cached) return cached;
    try {
        const posts = new Map();
        let end = Math.floor(Date.now() / 1000) + 1;
        let complete = false;
        // Bound upstream requests; report whether the archive reached its end.
        for (let page = 0; page < 10; page++) {
            const data = await getJSON(`${NEWS}?appid=${APP}&count=100&maxlength=0&enddate=${end}`);
            const items = data.appnews?.newsitems;
            if (!Array.isArray(items)) throw new Error('Unexpected Steam response');
            for (const item of items) {
                if (item.feedname !== 'steam_community_announcements') continue;
                posts.set(String(item.gid), {
                    id: String(item.gid), title: item.title, date: item.date,
                    body: item.contents || '', url: item.url,
                    category: category(item.title), cover: null
                });
            }
            if (items.length < 100) { complete = true; break; }
            const next = Math.min(...items.map(item => Number(item.date))) - 1;
            if (!Number.isFinite(next) || next >= end) break;
            end = next;
        }
        // Public Steam HTML supplies cover metadata. Keep the news API as the archive source.
        const diagnostics = [];
        try {
            const response = await fetch(EVENTS, { signal: AbortSignal.timeout(12000) });
            if (!response.ok) throw new Error('Steam returned ' + response.status);
            const events = extractEvents(await response.text());
            for (const event of events) enrich(event, posts);
            diagnostics.push({ source: 'news-html', returned: events.length });
        } catch (error) {
            diagnostics.push({ source: 'news-html', error: error.message });
        }
        const media = { enriched: [...posts.values()].filter(p => p.enriched).length, covers: [...posts.values()].filter(p => p.cover).length };
        const response = Response.json({ posts: [...posts.values()], complete, media, diagnostics }, { headers: { 'Cache-Control': 'public, max-age=600' } });
        waitUntil(cache.put(key, response.clone()).catch(() => {}));
        return response;
    } catch (error) {
        return Response.json({ error: 'Steam updates are temporarily unavailable.' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
    }
}
