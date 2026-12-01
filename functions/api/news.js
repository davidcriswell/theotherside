// Cloudflare Pages Function: same-origin Steam news proxy.
const APP = 2764750;
const NEWS = 'https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/';
const EVENTS = 'https://store.steampowered.com/events/ajaxgetpartnereventspageable/';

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

function enrich(event, posts) {
    const announcement = event.announcement_body || {};
    const post = [announcement.gid, event.gid, event.news_post_gid].map(id => posts.get(String(id))).find(Boolean);
    if (!post) return;
    let meta = {};
    try { meta = typeof event.jsondata === 'string' ? JSON.parse(event.jsondata) : event.jsondata || {}; } catch {}
    const clan = String(event.clan_steamid || announcement.clanid || '');
    const account = /^\d+$/.test(clan) ? String(BigInt(clan) & 0xffffffffn) : '44830744';
    const artwork = meta.localized_capsule_image;
    const hash = (Array.isArray(artwork) ? artwork.find(Boolean) : artwork) || meta.localized_title_image?.[0];
    if (account && typeof hash === 'string' && /^[a-f0-9]+\.(jpg|jpeg|png|webp|gif)$/i.test(hash)) {
        post.cover = `https://clan.fastly.steamstatic.com/images/${account}/${hash}`;
    }
    if (typeof announcement.body === 'string' && announcement.body.trim() && !post.body.includes('[img') && !post.body.includes('[video')) post.body = announcement.body;
    post.clan = account;
    post.enriched = true;
    post.category = category(post.title, event.event_type);
}

export async function onRequestGet({ request, waitUntil }) {
    const cache = caches.default;
    const key = new Request(new URL('/api/news?revision=media4', request.url));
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
        // Best-effort enrichment from Steam's undocumented event endpoint.
        // Never let an unavailable event endpoint break the news feed.
        try {
            for (let offset = 0; offset < 500; offset += 50) {
                const data = await getJSON(`${EVENTS}?appid=${APP}&clan_accountid=44830744&offset=${offset}&count=50&l=english&lang_list=0`);
                const events = data.events;
                if (!Array.isArray(events) || !events.length) break;
                for (const event of events) enrich(event, posts);
                if (events.length < 50) break;
            }
        } catch (error) { console.warn('Event enrichment unavailable', error.message); }
        // Fetch missing artwork by announcement ID in batches, not event ID.
        const missing = [...posts.values()].filter(post => !post.cover);
        const diagnostics = [];
        for (let i = 0; i < Math.min(missing.length, 1000); i += 40) {
            const batch = missing.slice(i, i + 40);
            const params = new URLSearchParams({
                announcement_gids: batch.map(post => post.id).join(','),
                lang_list: 'english'
            });
            try {
                const data = await getJSON(`https://store.steampowered.com/events/ajaxgetbatchedpartnerevent/?${params}`);
                const events = Array.isArray(data.events) ? data.events : [];
                for (const event of events) enrich(event, posts);
                diagnostics.push({ requested: batch.length, returned: events.length });
            } catch (error) {
                diagnostics.push({ requested: batch.length, error: error.message });
            }
        }
        const media = { enriched: [...posts.values()].filter(p => p.enriched).length, covers: [...posts.values()].filter(p => p.cover).length };
        const response = Response.json({ posts: [...posts.values()], complete, media, diagnostics }, { headers: { 'Cache-Control': 'public, max-age=600' } });
        waitUntil(cache.put(key, response.clone()).catch(() => {}));
        return response;
    } catch (error) {
        return Response.json({ error: 'Steam updates are temporarily unavailable.' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
    }
}
