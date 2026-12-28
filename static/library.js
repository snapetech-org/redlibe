// Device bookmarks are independent of both Reddit and optional server bookmarks.
(function () {
	"use strict";
	const byId = id => document.getElementById(id);
	const account = document.body.dataset.account || "";
	const key = "redlibe_bookmarks_v2:" + (account ? "user:" + account : "guest");
	const legacy = "redlib_power_readlater_v1";
	let timer;
	function notice(text, undo) {
		const el = byId("app-notice");
		if (!el) return;
		el.hidden = false;
		el.textContent = text + " ";
		if (undo) el.append(button(T("Undo"), () => { el.hidden = true; undo(); }));
		clearTimeout(timer);
		timer = setTimeout(() => el.hidden = true, undo ? 10000 : 5500);
	}
	function node(tag, label) {
		const el = document.createElement(tag);
		if (label) el.textContent = label;
		return el;
	}
	function button(label, act) {
		const btn = node("button", label);
		btn.type = "button";
		btn.onclick = act;
		return btn;
	}
	function internal(value) {
		try {
			if (typeof value !== "string" || !/^(?:\/(?!\/)|https?:\/\/)/i.test(value) || /[\\\r\n]/.test(value)) return "";
			const url = new URL(value, location.origin);
			return url.origin === location.origin && url.pathname.startsWith("/") && !url.pathname.startsWith("//")
				? url.pathname + url.search + url.hash : "";
		} catch (_) { return ""; }
	}
	function normalize(rows) {
		if (!Array.isArray(rows)) throw new TypeError("Expected a list");
		const unique = new Map();
		for (const [i, row] of rows.entries()) {
			if (!row || typeof row !== "object" || typeof row.permalink !== "string") throw new TypeError("Missing link");
			const link = internal(row.permalink);
			const match = link.match(/^\/(?:r\/[^/]+\/)?comments\/([a-z0-9]+)(?:\/|$)/i);
			const id = /^t1_[a-z0-9]+$/i.test(row.id) ? row.id.toLowerCase() : match ? "t3_" + match[1].toLowerCase() : (/^t3_[a-z0-9]+$/i.test(row.id) ? row.id.toLowerCase() : link || "unresolved:" + i);
			const prev = unique.get(id);
			const tags = Array.isArray(row.tags) ? row.tags.filter(t => typeof t === "string") : [];
			const dates = [Number(row.savedAt), Number(row.firstSavedAt), prev?.savedAt, prev?.firstSavedAt].filter(d => Number.isFinite(d) && d > 0 && d < 8640000000000000);
			unique.set(id, {id, title:prev?.title || String(row.title || ""), community:prev?.community || String(row.community || ""),
				permalink:prev?.permalink || link || row.permalink, tags:[...new Set([...(prev?.tags || []), ...tags])],
				savedAt:dates.length ? Math.max(...dates) : 0, firstSavedAt:dates.length ? Math.min(...dates) : 0});
		}
		return Array.from(unique.values()).sort((a,b)=>b.savedAt-a.savedAt);
	}
	let blocked = false;
	function load() {
		try {
			const value = localStorage.getItem(key);
			const items = normalize(JSON.parse(value ?? (account ? "[]" : localStorage.getItem(legacy) || "[]")));
			// Keep the original intact until an explicit device clear.
			if (value === null && items.length) write(items);
			return items;
		} catch (_) {
			blocked = true;
			notice(T("Couldn’t load your device bookmarks. Existing data has been left untouched."));
			return [];
		}
	}
	function write(items) {
		try {
			if (blocked) throw new Error();
			const data = JSON.stringify(items);
			localStorage.setItem(key, data);
			if (localStorage.getItem(key) !== data) throw new Error();
			return true;
		} catch (_) {
			notice(T("Bookmarks couldn’t be stored. Check available space and browser storage permissions."));
			return false;
		}
	}
	function update(items) {
		if (!write(items)) return false;
		refresh();
		return true;
	}
	function bookmark(el) {
		const d = el.dataset;
		return {id:d.postId, permalink:d.postPermalink, community:d.postCommunity, title:d.postTitle, savedAt:Date.now(), tags:[]};
	}
	function toggle(item) {
		const items = load();
		const old = items.find(i=>i.id===item.id);
		if (old) {
			if (update(items.filter(i=>i.id!==item.id))) notice(T("Removed from this device."), () => update(normalize([old, ...load()])));
		} else if (update(normalize([item, ...items]))) {
			notice(T("Saved on this device."), () => update(load().filter(i=>i.id!==item.id)));
		}
	}
	function tag(item) {
		const items = load(), target = items.find(i=>i.id===item.id) || item;
		const text = prompt(T("Tags, separated by commas"), target.tags.join(", "));
		if (text === null) return;
		target.tags = Array.from(new Set(text.split(",").map(t=>t.trim()).filter(Boolean)));
		if (update([target, ...items.filter(i=>i.id!==item.id)])) notice(T("Tags saved on this device."));
	}
	const list = byId("saved-list");
	let source = "device", remote = [], sequence = 0, activeSource, nextLink, loading;
	function render(items) {
		if (!list) return;
		const q = byId("saved-query").value.trim().toLowerCase();
		const matches = items.filter(item => [item.title,item.community,...item.tags].join(" ").toLowerCase().includes(q));
		list.replaceChildren();
		byId("saved-count").textContent = matches.length ? (matches.length === 1 ? T("1 bookmark") : T("{0} bookmarks", matches.length)) :
			(q ? T("No matching bookmarks.") : T("No bookmarks here yet. Select Save on a post to find it here."));
		for (const item of matches) {
			const box = node("article");
			const href = internal(item.permalink);
			const title = node(href ? "a" : "span", item.title || item.permalink);
			if (href) title.href = href;
			const meta = node("p", [item.community ? "r/" + item.community : "", ...item.tags, item.savedAt ? new Date(item.savedAt).toLocaleDateString() : ""].filter(Boolean).join(" · "));
			box.append(title, meta);
			if (source === "device") {
				box.append(button(T("Tags"), () => tag(item)),button(T("Remove"), () => toggle(item)));
			} else {
				box.append(button(T("Copy to device"), () => {
					if (update(normalize([...load(), item]))) notice(T("Copied to this device."));
				}));
			}
			if (!href) box.append(node("p",T("This link needs review. Export bookmarks to recover the original address.")));
			list.append(box);
		}
		if (source !== "device" && activeSource) {
			if (nextLink) list.append(button(loading ? T("Loading…") : T("Load more to search older saves"), () => {
				if (!loading) openSource(activeSource, nextLink);
			}));
			const more = node("a",source === "reddit" ? T("Manage all Reddit saves") : T("Manage all server saves"));
			more.href = activeSource.dataset.url;
			list.append(more);
		}
	}
	function refresh() {
		const items = load();
		const index = new Map(items.map(item=>[item.id,item]));
		for (const el of document.querySelectorAll("[data-post-id][data-post-permalink]")) {
			const item = index.get(el.dataset.postId);
			const btn = el.querySelector(".local_readlater_btn");
			if (!btn) continue;
			btn.textContent = item ? T("Saved") : T("Save");
			btn.setAttribute("aria-pressed", String(!!item));
			btn.classList.toggle("active", !!item);
			btn.title = item ? T("Remove from this device") : T("Save on this device");
			const tag = el.querySelector(".local_tag_btn");
			if (tag) { tag.textContent = item?.tags.length ? T("Tags ({0})", item.tags.join(", ")) : T("Tag"); }
		}
		if (!blocked) render(source === "device" ? items : remote);
	}
	document.addEventListener("click", e => {
		const btn = e.target.closest(".local_readlater_btn, .local_tag_btn");
		const el = btn?.closest("[data-post-id][data-post-permalink]");
		if (!el) return;
		if (btn.classList.contains("local_tag_btn")) tag(bookmark(el));
		else toggle(bookmark(el));
	});
	async function openSource(btn, page) {
		const current = ++sequence;
		activeSource = btn;
		source = btn.dataset.source;
		document.querySelectorAll("[data-source]").forEach(b=>b.setAttribute("aria-pressed", String(b===btn)));
		byId("saved-manage").hidden = source !== "device";
		if (source === "device") return refresh();
		if (!page) {
			remote = [];
			nextLink = null;
			list.replaceChildren();
		}
		loading = true;
		byId("saved-count").textContent = T("Loading bookmarks…");
		try {
			const res = await fetch(page || btn.dataset.url, {redirect:"error", cache:"no-store"});
			if (!res.ok) throw new Error();
			const doc = new DOMParser().parseFromString(await res.text(), "text/html");
			if (current !== sequence) return;
			if (doc.body.dataset.account !== account || doc.querySelector("#error")) throw new Error();
			const rows = Array.from(doc.querySelectorAll("[data-post-permalink]")).map(bookmark);
			rows.forEach(item=>item.savedAt=0);
			remote = normalize([...remote,...rows]);
			const next = doc.querySelector("a[accesskey=N]")?.getAttribute("href");
			const target = next ? new URL(next,res.url) : null;
			nextLink = target && target.origin === location.origin && target.pathname === btn.dataset.url && target.href !== res.url ? target.href : null;
			loading = false;
			render(remote);
		} catch (_) {
			if (current !== sequence) return;
			loading = false;
			render(remote);
			byId("saved-count").textContent = T("Couldn’t load these bookmarks. Check your connection and try again.");
		}
	}
	if (list) {
		document.querySelectorAll("[data-source]").forEach(b=>b.onclick=()=>openSource(b));
		byId("saved-query").oninput = refresh;
		byId("export-bookmarks").onclick = () => {
			const link = node("a");
			link.href = URL.createObjectURL(new Blob([JSON.stringify(load(),null,2)], {type:"application/json"}));
			link.download = "Redlibe-bookmarks.json";
			link.click();
			setTimeout(()=>URL.revokeObjectURL(link.href),2000);
		};
		byId("import-bookmarks").onchange = async e => {
			const file = e.target.files[0];
			if (!file) return;
			try {
				if (file.size > 5000000) throw new Error();
				const rows = normalize(JSON.parse(await file.text()));
				if (rows.some(r=>!internal(r.permalink))) throw new Error();
				if (update(normalize([...load(),...rows]))) notice(T("Bookmarks merged."));
			} catch (_) { notice(T("Choose a Redlibe bookmarks file smaller than 5 MB.")); }
			e.target.value = "";
		};
		byId("clear-bookmarks").onclick = () => {
			if (!confirm(T("Clear bookmarks and tags for this profile on this device?"))) return;
			if (update([]) && !account) localStorage.removeItem(legacy);
		};
	}
	window.RedlibeLibrary = {load, notice};
	window.addEventListener("storage", e => { if (e.key === key) refresh(); });
	window.addEventListener("pageshow", refresh);
	refresh();
})();
