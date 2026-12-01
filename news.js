/* Steam news cards, archive search and safe multimedia rendering. */
(() => {
    const grid = document.querySelector('#news-grid');
    const article = document.querySelector('#article-content');
    if (!grid && !article) return;
    const status = document.querySelector('#news-status');
    const archive = grid?.dataset.mode === 'archive';
    const steam = 'https://store.steampowered.com/news/app/2764750';
    const categories = ['All Updates', 'Development', 'Patch Notes', 'Events', 'Announcements'];
    let posts = [], selected = categories[0], limit = 12, complete = false;
    const search = document.querySelector('#news-search');
    const sort = document.querySelector('#news-sort');
    const more = document.querySelector('#news-more');

    function element(tag, text, className) {
        const node = document.createElement(tag);
        if (text) node.textContent = text;
        if (className) node.className = className;
        return node;
    }
    function safeURL(value) {
        try {
            const url = new URL(value.replace(/&amp;/g, '&').replace(/\{STEAM_CLAN_(?:LOC_)?IMAGE\}/gi, 'https://clan.fastly.steamstatic.com/images'));
            return url.protocol === 'https:' ? url.href : null;
        } catch { return null; }
    }
    function plain(body) {
        return body.replace(/\[img[^\]]*\][\s\S]*?\[\/img\]/gi, ' ').replace(/\[[^\]]+\]/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    function imageSource(token) {
        const match = token.match(/^\[img([^\]]*)\]([\s\S]*?)\[\/img\]$/i);
        if (!match) return null;
        const attr = match[1].match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s]+))/i);
        return safeURL((attr ? attr[1] || attr[2] || attr[3] : match[2]).trim());
    }
    function firstImage(body) {
        const images = body.match(/\[img[^\]]*\][\s\S]*?\[\/img\]/gi) || [];
        return images.map(imageSource).find(url => url && !url.includes('c1a8e27c3ad9b0c035bfc66b7ff033e41768f649')) || null;
    }
    function date(post) {
        return new Date(post.date * 1000).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    }
    function link(url, label) {
        const a = element('a', label, 'text-link');
        a.href = safeURL(url || '') || steam;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        return a;
    }
    // Parse a limited BBCode subset into DOM nodes; never inject remote HTML.
    function articleBody(body) {
        // Steam videos often store their source in attributes, not the tag body.
        body = body.replace(/\[video\s+([^\]]+)\]([\s\S]*?)\[\/video\]/gi, (all, attrs, inner) => {
            const source = attrs.match(/(?:mp4|webm|src)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s]+))/i);
            return source ? `[video]${source[1] || source[2] || source[3]}[/video]` : all;
        });
        const root = element('div', '', 'news-article-body');
        const stack = [{ tag: '', node: root }];
        const tags = { b: 'strong', i: 'em', u: 'u', s: 's', h1: 'h3', h2: 'h4', h3: 'h5', list: 'ul', olist: 'ol', quote: 'blockquote', code: 'pre', p: 'p' };
        const tokens = body.match(/\[img[^\]]*\][\s\S]*?\[\/img\]|\[video[^\]]*\][\s\S]*?\[\/video\]|\[previewyoutube=[^\]]+\](?:\[\/previewyoutube\])?|\[youtube\][\s\S]*?\[\/youtube\]|\[[^\]]+\]|[^[]+|\[/gi) || [];
        for (const token of tokens) {
            const parent = stack[stack.length - 1].node;
            let match;
            if ((match = token.match(/^\[img[^\]]*\]([\s\S]*?)\[\/img\]$/i))) {
                const src = imageSource(token);
                if (src) { const img = element('img'); img.src = src; img.alt = 'Announcement image'; img.loading = 'lazy'; parent.append(img); }
            } else if ((match = token.match(/^\[previewyoutube=([\w-]{11})(?:;[^\]]*)?\]/i)) || (match = token.match(/^\[youtube\]([\w-]{11})\[\/youtube\]$/i))) {
                const id = match[1];
                const frame = element('iframe');
                frame.src = `https://www.youtube-nocookie.com/embed/${id}`;
                frame.title = 'Announcement video'; frame.loading = 'lazy'; frame.allowFullscreen = true;
                parent.append(frame);
            } else if ((match = token.match(/^\[video[^\]]*\]([\s\S]*?)\[\/video\]$/i))) {
                const src = safeURL(match[1].trim());
                if (src && /\.(?:mp4|webm)(?:\?|$)/i.test(src)) { const video = element('video'); video.src = src; video.controls = true; video.preload = 'none'; parent.append(video); }
                else if (src) parent.append(link(src, 'Watch video ↗'));
            } else if ((match = token.match(/^\[url=(.*?)\]$/i))) {
                const node = link(match[1].replace(/^['"]|['"]$/g, ''), ''); parent.append(node); stack.push({ tag: 'url', node });
            } else if ((match = token.match(/^\[\/(\w+)\]$/))) {
                const index = stack.map(item => item.tag).lastIndexOf(match[1].toLowerCase());
                if (index > 0) stack.length = index;
            } else if (token === '[*]') {
                if (stack.at(-1).tag === '*') stack.pop();
                const node = element('li'); stack.at(-1).node.append(node); stack.push({ tag: '*', node });
            } else if ((match = token.match(/^\[(\w+)\]$/)) && tags[match[1].toLowerCase()]) {
                const tag = match[1].toLowerCase(); const node = element(tags[tag]); parent.append(node); stack.push({ tag, node });
            } else if (!/^\[[^\]]+\]$/.test(token)) {
                parent.append(document.createTextNode(token));
            }
        }
        return root;
    }
    // Build readable URLs from titles. Older posts retain priority on collisions.
    function assignSlugs(items) {
        const used = new Set();
        const ordered = [...items].sort((a, b) => a.date - b.date || String(a.id).localeCompare(String(b.id)));

        for (const post of ordered) {
            const base = post.title.normalize('NFKD')
                .replace(/[\u0300-\u036f]/g, '')
                .toLowerCase()
                .replace(/&/g, ' and ')
                .replace(/['’]/g, '')
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '')
                .slice(0, 140)
                .replace(/-+$/g, '') || 'steam-update';
            const day = new Date(post.date * 1000).toISOString().slice(0, 10);
            let slug = base;
            let count = 2;

            if (used.has(slug)) {
                slug = `${base}-${day}`;
            }
            while (used.has(slug)) {
                slug = `${base}-${day}-${count++}`;
            }
            used.add(slug);
            post.slug = slug;
        }
    }

    function articleURL(post) {
        return `/news/${post.slug}`;
    }

    // Render the full announcement on its own page, using the existing safe parser.
    function showArticle(post) {
        const message = document.querySelector('#article-status');
        const share = document.querySelector('#article-share');
        const heading = element('h1', post.title);
        const cover = safeURL(post.cover || '') || firstImage(post.body);
        const nodes = [element('p', `${post.category} · ${date(post)}`, 'news-meta'), heading];

        if (cover) {
            const image = element('img', '', 'article-hero');
            image.src = cover;
            image.alt = '';
            image.addEventListener('error', () => { image.hidden = true; });
            nodes.push(image);
        }

        nodes.push(articleBody(post.body), link(post.url, 'Read original on Steam ↗'));
        article.replaceChildren(...nodes);
        document.title = `${post.title} | The Other Side`;
        document.querySelector('meta[name="description"]').content = plain(post.body).slice(0, 160);
        const canonical = element('link');
        canonical.rel = 'canonical';
        canonical.href = new URL(articleURL(post), location.origin).href;
        document.head.append(canonical);
        message.textContent = '';
        share.hidden = false;
        share.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(canonical.href);
                message.textContent = 'Link copied!';
            } catch {
                message.textContent = 'Copy the article URL from your browser address bar.';
            }
        });
    }

    function card(post) {
        const node = element('article', '', 'news-card');
        const img = element('img', '', 'news-cover');
        const cover = safeURL(post.cover || '') || firstImage(post.body);
        if (cover) img.src = cover;
        else img.hidden = true;
        img.alt = ''; img.loading = 'lazy';
        img.addEventListener('error', () => { const alternate = firstImage(post.body); if (alternate && img.src !== alternate && !img.dataset.retried) { img.dataset.retried = 'true'; img.src = alternate; } else img.hidden = true; });
        const body = element('div', '', 'news-card-body');
        const summary = plain(post.body);
        body.append(element('div', `${post.category} · ${date(post)}`, 'news-meta'), element('h3', post.title), element('p', summary.slice(0, 200) + (summary.length > 200 ? '…' : '')));
        const a = element('a', 'READ FULL UPDATE →', 'btn secondary');
        a.href = articleURL(post);
        body.append(a);
        node.append(img, body); return node;
    }
    function render() {
        const query = (search?.value || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const matches = posts.filter(post => (selected === categories[0] || selected === post.category) && `${post.title} ${plain(post.body)}`.toLowerCase().includes(query));
        matches.sort((a, b) => sort?.value === 'old' ? a.date - b.date : b.date - a.date);
        grid.replaceChildren(...matches.slice(0, archive ? limit : 3).map(card));
        status.textContent = matches.length ? (archive ? `${matches.length} updates found${complete ? '' : ' in the available archive'}` : '') : 'No matching updates found.';
        if (more) more.hidden = matches.length <= limit;
    }
    if (archive) {
        const filters = document.querySelector('#news-filters');
        function selectCategory(value) {
            selected = value; limit = 12;
            for (const button of filters.children) button.setAttribute('aria-pressed', String(button.textContent === value));
            render();
        }
        for (const category of categories) {
            const button = element('button', category); button.type = 'button'; button.setAttribute('aria-pressed', String(category === selected));
            button.onclick = () => selectCategory(category); filters.append(button);
        }
        search.oninput = () => { limit = 12; render(); };
        sort.onchange = () => { limit = 12; render(); };
        document.querySelector('#news-reset').onclick = () => { search.value = ''; sort.value = 'new'; selectCategory(categories[0]); };
        more.onclick = () => { limit += 12; render(); };
    }
    fetch('/api/news').then(response => {
        if (!response.ok) throw new Error('News unavailable');
        return response.json();
    }).then(data => {
        if (!Array.isArray(data.posts)) throw new Error('Invalid news response');
        posts = data.posts;
        complete = data.complete;
        assignSlugs(posts);

        if (article) {
            const slug = location.pathname.replace(/^\/news\//, '').replace(/\/$/, '');
            const post = posts.find(item => item.slug === slug);
            if (post) {
                showArticle(post);
            } else {
                document.querySelector('#article-status').textContent = 'This update could not be found in the available archive.';
            }
            return;
        }

        if (archive) {
            const id = new URLSearchParams(location.search).get('post');
            const post = posts.find(item => item.id === id);
            if (post) {
                location.replace(articleURL(post));
                return;
            }
            document.querySelector('#news-controls').hidden = false;
        }
        render();
    }).catch(() => {
        const message = article ? document.querySelector('#article-status') : status;
        message.replaceChildren(document.createTextNode('News is temporarily unavailable. '), link(steam, 'Read updates on Steam ↗'));
    });
})();
