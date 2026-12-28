
// Emoji picker functionality
(function() {
	var emojis = Array.from("😀😃😄😁😆😂🤣😊😇🙂😉😍🥰😘😎🤩😅😢😡😱🤔😔😴🤯🥳🤗😬🙃👍👎👌👏🙌🤝🙏💪💚🔥✨🎉💯🌱🌻🐱🐶💡");
	var emojiPickerInitialized = false;
	function initEmojiPickers() {
		if (emojiPickerInitialized) return;
		emojiPickerInitialized = true;
		document.querySelectorAll('.emoji-btn').forEach(function(btn) {
			btn.addEventListener('click', function(e) {
				e.stopPropagation();
				e.preventDefault();
				var textarea = btn.closest('form').querySelector('textarea[name="text"], textarea[name="comment"]');
				if (!textarea) textarea = btn.closest('form').querySelector('textarea');
				if (!textarea) return;
				var picker = btn.nextElementSibling;
				if (!picker || !picker.classList.contains('emoji-picker')) {
					picker = document.createElement('div');
					picker.className = 'emoji-picker';
					picker.innerHTML = emojis.slice(0, 150).map(function(emoji) {
						return '<button type="button" class="emoji-item">' + emoji + '</button>';
					}).join('');
					btn.parentNode.insertBefore(picker, btn.nextSibling);
					picker.querySelectorAll('.emoji-item').forEach(function(item) {
						item.addEventListener('click', function(e) {
							e.preventDefault();
							var emoji = item.textContent;
							var start = textarea.selectionStart;
							var end = textarea.selectionEnd;
							var text = textarea.value;
							textarea.value = text.substring(0, start) + emoji + text.substring(end);
							textarea.selectionStart = textarea.selectionEnd = start + emoji.length;
							textarea.dispatchEvent(new Event('input', { bubbles: true }));
							textarea.focus();
						});
					});
					picker.addEventListener('click', function(e) { e.stopPropagation(); });
				}
				document.querySelectorAll('.emoji-picker').forEach(function(p) {
					if (p !== picker) p.style.display = 'none';
				});
				picker.style.display = picker.style.display === 'block' ? 'none' : 'block';
			});
		});
		document.addEventListener('click', function() {
			document.querySelectorAll('.emoji-picker').forEach(function(p) { p.style.display = 'none'; });
		});
	}
	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', initEmojiPickers);
	} else {
		initEmojiPickers();
	}
})();

// Writes stay on the current screen until the server confirms them.
(function () {
	"use strict";
	const byId = id => document.getElementById(id);
	const kind = byId("kind");
	const updateType = () => {
		if (!kind || !byId("url_field")) return;
		const link = kind.value === "link";
		byId("url_field").hidden = !link;
		byId("url").required = link;
		byId("url").disabled = !link;
	};
	kind?.addEventListener("change", updateType);
	document.querySelectorAll(".reply_box").forEach(box => {
		box.addEventListener("toggle", () => {
			if (box.open) box.querySelector("textarea")?.focus();
		});
		box.querySelector(".reply_cancel_btn")?.addEventListener("click", () => {
			box.open = false;
			box.querySelector("summary").focus();
		});
	});
	const threads = Array.from(document.querySelectorAll("[data-top-level-comment]"));
	function move(back) {
		const items = back ? threads.slice().reverse() : threads;
		const target = items.find(t => back ? t.getBoundingClientRect().top < 0 : t.getBoundingClientRect().top > 115) || items[0];
		target?.scrollIntoView({ block: "start" });
		target?.querySelector("summary")?.focus({ preventScroll: true });
	}
	byId("comment_prev")?.addEventListener("click", () => move(true));
	byId("comment_next")?.addEventListener("click", () => move(false));
	const account = document.body.dataset.account || "guest";
	const drafts = new Map();
	function feedback(form, text, role = "status") {
		let el = form.querySelector(".action_feedback");
		if (!el) {
			el = document.createElement("p");
			el.className = "action_feedback";
			form.append(el);
		}
		el.setAttribute("role", role);
		el.textContent = text;
	}
	document.querySelectorAll(".reply_form, .edit_form, #submit_form, form[action='/inbox/compose']").forEach(form => {
		const fields = Array.from(form.querySelectorAll("textarea, select, input:not([type=hidden])")).filter(f => f.name);
		const key = ["redlibe-draft", account, form.getAttribute("action"), form.elements.namedItem("parent")?.value ||
			form.elements.namedItem("thing_id")?.value || location.pathname].join(":");
		drafts.set(form, key);
		try {
			const draft = JSON.parse(sessionStorage.getItem(key));
			if (draft) {
				for (const f of fields) if (typeof draft[f.name] === "string") f.value = draft[f.name];
				feedback(form, T("Draft restored in this tab."));
				const label = form.closest("details")?.querySelector("summary");
				if (label) label.append(" · " + T("Draft"));
			}
		} catch (_) { /* editor remains usable without storage */ }
		form.addEventListener("input", () => {
			try {
				sessionStorage.setItem(key, JSON.stringify(Object.fromEntries(fields.map(f => [f.name, f.value]))));
			} catch (_) { feedback(form, T("Draft storage unavailable. Keep this tab open.")); }
		});
	});
	updateType();
	document.addEventListener("submit", async event => {
		const form = event.target;
		if (event.defaultPrevented || !(form instanceof HTMLFormElement)) return;
		const confirmation = form.dataset.confirm || (form.querySelector('input[name="action"][value="delete"]') && T("Permanently delete this content?"));
		if (confirmation && !confirm(confirmation)) { event.preventDefault(); return; }
		const path = form.getAttribute("action");
		if (!drafts.has(form) && !["/vote", "/save", "/edit", "/comment", "/block", "/report", "/inbox/read", "/inbox/read-all"].includes(path)) return;
		event.preventDefault();
		if (form.getAttribute("aria-busy") === "true") return;
		const data = new URLSearchParams(new FormData(form));
		const submitter = event.submitter;
		if (submitter?.name) data.set(submitter.name, submitter.value);
		form.setAttribute("aria-busy", "true");
		const controls = Array.from(form.querySelectorAll("button, textarea, input, select")).filter(f => !f.disabled);
		controls.forEach(el => el.disabled = true);
		try {
			const res = await fetch(path, {method: "POST", body: data, headers: {"X-Redlibe-Action":"1"}, redirect:"error"});
			if (res.status !== 204) {
				feedback(form, res.status === 422 ? await res.text() : T("Couldn’t confirm this change. Check your sign-in and retry."), "alert");
				return;
			}
			if (drafts.has(form)) try { sessionStorage.removeItem(drafts.get(form)); } catch (_) {}
			if (path === "/block" || path === "/report") {
				feedback(form, path === "/block" ? T("Blocked on Reddit.") : T("Report sent to Reddit."));
				submitter.hidden = true;
			} else if (path === "/vote") {
				for (const btn of form.querySelectorAll("button[name=dir]")) {
					const dir = btn.classList.contains("upvote") ? "1" : "-1";
					const active = data.get("dir") === dir;
					btn.value = active ? "0" : dir;
					btn.setAttribute("aria-pressed", String(active));
				}
				feedback(form, data.get("dir") === "0" ? T("Vote removed") : T("Voted"));
			} else if (path === "/save") {
				const saved = data.get("action") === "save";
				const button = form.querySelector("button");
				button.value = saved ? "unsave" : "save";
				button.setAttribute("aria-pressed", String(saved));
				button.textContent = saved ? T("Saved on Reddit") : T("Save on Reddit");
				if (!saved && location.pathname.endsWith("/saved")) form.closest(".post")?.remove();
			} else {
				const next = new URL(res.headers.get("X-Redlibe-Location") || "/", location.origin);
				if (next.origin === location.origin) location.assign(next.href);
				else location.reload();
			}
		} catch (_) {
			feedback(form, T("Connection lost. Check whether the change appeared before retrying."), "alert");
		} finally {
			controls.forEach(el => el.disabled = false);
			form.removeAttribute("aria-busy");
			if (submitter?.isConnected) submitter.focus({preventScroll:true});
		}
	});
})();

// Resume the same discussion after either granting or declining sign-in.
for (const link of document.querySelectorAll('a[href="/login"]')) {
	if (location.pathname !== "/login" && !location.pathname.startsWith("/auth/")) {
		link.href = "/login?return_to=" + encodeURIComponent(location.pathname + location.search + location.hash);
	}
}

(function () {
	const path = location.pathname;
	const page = /^\/(explore|search|go)/.test(path) ? "explore" : /^\/saved/.test(path) ? "saved" :
		/^\/inbox/.test(path) ? "inbox" : /^\/(login|settings|user)/.test(path) ? "settings" : "home";
	document.querySelector('[data-tab="' + page + '"]')?.setAttribute("aria-current", "page");
	const nav = document.querySelector(".app_nav");
	if (nav && window.ResizeObserver) new ResizeObserver(() => {
		document.documentElement.style.setProperty("--nav-h", nav.offsetHeight + "px");
		if (nav.classList.contains("fixed_navbar")) document.body.style.paddingTop = nav.offsetHeight + "px";
	}).observe(nav);
	const feed = document.getElementById("feed_items");
	const groups = new Map();
	if (feed?.dataset.mode === "catchup") {
		feed.querySelectorAll("[data-cluster]").forEach(el => {
			const id = el.dataset.cluster;
			if (!id) return;
			if (!groups.has(id)) groups.set(id, []);
			groups.get(id).push(el);
		});
		for (const [first, ...others] of groups.values()) {
			if (!others.length) continue;
			const btn = document.createElement("button");
			btn.type = "button";
			const toggle = open => {
				others.forEach(el => el.hidden = !open);
				btn.setAttribute("aria-expanded", String(open));
				btn.textContent = open ? T("Hide related discussions") : T("Show {0} similar", others.length);
			};
			toggle(false);
			btn.onclick = () => toggle(others[0].hidden);
			first.querySelector(".feed_cluster")?.replaceWith(btn);
		}
	}
	document.querySelectorAll('form[action^="/action/"]').forEach(form => {
		if (!form.querySelector('input[name="return_to"]')) return;
		form.addEventListener("submit", () => {
			try { sessionStorage.setItem("redlibe-return", JSON.stringify([path + location.search, scrollY, Date.now()])); } catch (_) {}
		});
	});
	try {
		const saved = JSON.parse(sessionStorage.getItem("redlibe-return"));
		if (saved && saved[0] === path + location.search && Date.now()-saved[2] < 60000) {
			sessionStorage.removeItem("redlibe-return");
			requestAnimationFrame(() => scrollTo(0,saved[1]));
		}
	} catch (_) {}
})();
