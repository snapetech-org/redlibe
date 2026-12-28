(function() {
	"use strict";

	var scope = document.body.dataset.account ? ":" + document.body.dataset.account : "";
	var LS_PROFILES = "redlib_profiles_v1" + scope;
	var palette;
	var paletteInput;
	var paletteList;

	function webUrl(value) {
		if (!value) return null;
		try {
			var url = new URL(value, window.location.href);
			return url.protocol === "https:" || url.protocol === "http:" ? url : null;
		} catch (_) {
			return null;
		}
	}

	function openLocalUrl(value) {
		var url = webUrl(value);
		if (url && url.origin === window.location.origin) window.location.assign(url.href);
	}

	function safeJsonParse(s, fallback) {
		try { return JSON.parse(s || ""); } catch (_) { return fallback; }
	}

	function loadProfiles() {
		return safeJsonParse(localStorage.getItem(LS_PROFILES), []);
	}

	function saveProfiles(items) {
		localStorage.setItem(LS_PROFILES, JSON.stringify(items.slice(0, 50)));
	}

	function ensurePalette() {
		if (palette) return palette;
		palette = document.createElement("div");
		palette.className = "power_palette";
		palette.hidden = true;
		palette.innerHTML =
			'<div class="power_palette_backdrop" data-close="1"></div>' +
			'<div class="power_palette_panel" role="dialog" aria-modal="true" aria-label="' + T("Command palette") + '">' +
			'<div class="power_palette_header">' +
			'<input id="power_palette_input" type="search" placeholder="' + T("Command palette (Ctrl/Cmd+K)") + '" autocomplete="off">' +
			'</div>' +
			'<div class="power_palette_help">' + T("Feed: j/k move, o open, r read, s save, a archive | Comments: j/k, [ ] collapse/expand | g+r reader, g+c channels, g+h home | Ctrl+K palette") + '</div>' +
			'<ul id="power_palette_list" class="power_palette_list" role="listbox"></ul>' +
			'</div>';
		document.body.appendChild(palette);
		paletteInput = palette.querySelector("#power_palette_input");
		paletteList = palette.querySelector("#power_palette_list");
		palette.addEventListener("click", function(e) {
			if (e.target && e.target.getAttribute("data-close") === "1") closePalette();
			var item = e.target.closest(".power_palette_item");
			if (item) {
				var href = item.getAttribute("data-href");
				var action = item.getAttribute("data-action");
				if (action === "focus-search") {
					var s = document.getElementById("search");
					if (s) { s.focus(); s.select && s.select(); }
					closePalette();
				} else if (href) {
					openLocalUrl(href);
				}
			}
		});
		paletteInput.addEventListener("input", renderPaletteList);
		paletteInput.addEventListener("keydown", function(e) {
			if (e.key === "Escape") { closePalette(); return; }
			if (e.key === "Enter") {
				var first = paletteList.querySelector(".power_palette_item:not([hidden])");
				if (first) first.click();
			}
		});
		return palette;
	}

	var paletteCommands = [];

	function refreshPaletteCommands() {
		var cmds = [
			{ label: T("Go: Home"), href: "/" },
			{ label: T("Go: Popular"), href: "/r/popular" },
			{ label: T("Go: All"), href: "/r/all" },
			{ label: T("Go: Settings"), href: "/settings" },
			{ label: T("Action: Focus Search"), action: "focus-search" }
		];
		cmds.push({ label: T("Go to Saved"), href: "/saved" });
		var loginLink = document.getElementById("login_link");
		if (loginLink) cmds.push({ label: T("Go: Login"), href: loginLink.getAttribute("href") || "/login" });
		window.RedlibeLibrary.load().forEach(function(item) {
			var tags = item.tags && item.tags.length ? " [" + item.tags.join(", ") + "]" : "";
			cmds.push({ label: T("Read later: {0}", item.title || item.permalink) + tags, href: item.permalink });
		});
		paletteCommands = cmds;
		renderPaletteList();
	}

	function renderPaletteList() {
		if (!paletteList) return;
		var q = ((paletteInput && paletteInput.value) || "").trim().toLowerCase();
		paletteList.innerHTML = "";
		paletteCommands.forEach(function(cmd) {
			if (q && cmd.label.toLowerCase().indexOf(q) === -1) return;
			var li = document.createElement("li");
			li.className = "power_palette_item";
			li.tabIndex = 0;
			li.setAttribute("role", "option");
			li.textContent = cmd.label;
			if (cmd.href) li.setAttribute("data-href", cmd.href);
			if (cmd.action) li.setAttribute("data-action", cmd.action);
			li.addEventListener("keydown", function(e) { if (e.key === "Enter") li.click(); });
			paletteList.appendChild(li);
		});
		if (!paletteList.children.length) {
			var empty = document.createElement("li");
			empty.className = "power_palette_empty";
			empty.textContent = T("No matching commands");
			paletteList.appendChild(empty);
		}
	}

	function openPalette() {
		ensurePalette();
		refreshPaletteCommands();
		palette.hidden = false;
		document.body.classList.add("power_palette_open");
		setTimeout(function() { if (paletteInput) paletteInput.focus(); }, 0);
	}

	function closePalette() {
		if (!palette) return;
		palette.hidden = true;
		document.body.classList.remove("power_palette_open");
	}

	function attachGlobalKeyboard() {
		var gChord = false, gChordTimer = null;
		document.addEventListener("keydown", function(e) {
			var target = e.target;
			var typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
			if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) {
				e.preventDefault();
				if (palette && !palette.hidden) closePalette(); else openPalette();
				gChord = false;
				return;
			}
			if (typing) return;
			// g-chord navigation
			if (gChord) {
				gChord = false;
				clearTimeout(gChordTimer);
				if (e.key === "r") { e.preventDefault(); window.location.href = "/reader/my-subs"; }
				else if (e.key === "c") { e.preventDefault(); window.location.href = "/channels"; }
				else if (e.key === "h") { e.preventDefault(); window.location.href = "/"; }
				return;
			}
			if (e.key === "g") {
				gChord = true;
				gChordTimer = setTimeout(function() { gChord = false; }, 1000);
				return;
			}
			if (e.key === "?") {
				e.preventDefault();
				openPalette();
			}
		});
	}

	function attachCommentPower() {
		// Persist collapse state (CSP-safe replacement for inline script)
		document.querySelectorAll("details.comment_right[data-comment-id]").forEach(function(details) {
			if (details.getAttribute("data-power-bound") === "1") return;
			details.setAttribute("data-power-bound", "1");
			details.addEventListener("toggle", function() {
				if (document.body.dataset.history === "off") return;
				var id = details.getAttribute("data-comment-id");
				if (!id) return;
				var action = details.open ? "expand" : "collapse";
				fetch("/comment-collapse", {
					method: "POST",
					headers: { "Content-Type": "application/x-www-form-urlencoded" },
					body: "id=" + encodeURIComponent(id) + "&action=" + action,
					credentials: "same-origin"
				}).catch(function() {});
			});
		});

		var threads = Array.prototype.slice.call(document.querySelectorAll(".thread[data-top-level-comment]"));
		if (!threads.length) return;

		function visibleThreadIndex() {
			var i = threads.findIndex(function(t) { return t.getBoundingClientRect().top >= -10; });
			return i < 0 ? 0 : i;
		}
		function scrollToThread(index) {
			if (index >= 0 && index < threads.length) {
				threads[index].scrollIntoView({ behavior: "smooth", block: "start" });
				var firstDetails = threads[index].querySelector("details.comment_right");
				if (firstDetails) firstDetails.focus();
			}
		}
		function setThreadCollapsed(index, collapsed) {
			var details = threads[index] && threads[index].querySelector("details.comment_right");
			if (!details) return;
			details.open = !collapsed;
		}
		document.addEventListener("keydown", function(e) {
			var t = e.target;
			if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
			if (e.key === "j") { e.preventDefault(); scrollToThread((visibleThreadIndex() + 1) % threads.length); }
			else if (e.key === "k") { e.preventDefault(); scrollToThread((visibleThreadIndex() + threads.length - 1) % threads.length); }
			else if (e.key === "[") { e.preventDefault(); setThreadCollapsed(visibleThreadIndex(), true); }
			else if (e.key === "]") { e.preventDefault(); setThreadCollapsed(visibleThreadIndex(), false); }
			else if (e.shiftKey && e.key === "C") {
				e.preventDefault();
				document.querySelectorAll("details.comment_right[data-comment-id]").forEach(function(d) { d.open = false; });
			} else if (e.shiftKey && e.key === "E") {
				e.preventDefault();
				document.querySelectorAll("details.comment_right[data-comment-id]").forEach(function(d) { d.open = true; });
			}
		});
	}

	function attachMediaFallbacks() {
		document.querySelectorAll("video.post_media_video").forEach(function(video) {
			if (video.getAttribute("data-fallback-bound") === "1") return;
			video.setAttribute("data-fallback-bound", "1");
			video.addEventListener("error", function() {
				var parent = video.closest(".post");
				if (!parent) return;
				if (parent.querySelector(".video_fallback_hint")) return;
				var wrap = document.createElement("div");
				wrap.className = "video_fallback_hint";
				var permalink = parent.getAttribute("data-post-permalink") || "";
				var direct = video.getAttribute("src") || "";
				var source = video.querySelector('source[type="video/mp4"]');
				if (!direct && source) direct = source.getAttribute("src") || "";
				var alt = video.querySelector('source[type="application/vnd.apple.mpegurl"]');
				var hls = alt ? (alt.getAttribute("src") || "") : "";
				var message = document.createElement("strong");
				message.textContent = T("Video playback failed here.");
				var retry = document.createElement("button");
				retry.type = "button";
				retry.className = "vf_retry";
				retry.textContent = T("Retry");
				wrap.append(message, " ", retry);

				[
					[permalink, T("Open post")],
					[direct, T("Open MP4"), "nofollow"],
					[hls, T("Open HLS"), "nofollow"]
				].forEach(function(link) {
					var url = webUrl(link[0]);
					if (!url) return;
					var anchor = document.createElement("a");
					anchor.href = url.href;
					anchor.textContent = link[1];
					if (link[2]) anchor.rel = link[2];
					wrap.append(" ", anchor);
				});
				var mediaContainer = video.closest(".post_media_content") || video.parentElement;
				if (mediaContainer) mediaContainer.appendChild(wrap);
				retry.addEventListener("click", function() {
					try {
						video.load();
						video.play && video.play().catch(function() {});
					} catch (_) {}
				});
			});
		});
	}

	function attachSettingsProfiles() {
		var note = document.getElementById("settings_note");
		var settings = document.getElementById("settings");
		if (!note || !settings) return;
		var current = document.getElementById("current_prefs_urlencoded");
		var panel = document.createElement("div");
		panel.className = "settings_profiles_panel";
		panel.innerHTML =
			'<h3>' + T("Profiles") + '</h3>' +
			'<p>' + T("Save local profiles for subscriptions/filters/preferences (work, news, hobbies) without a Reddit account.") + '</p>' +
			'<div class="settings_profiles_actions">' +
			'<input type="text" id="settings_profile_name" placeholder="' + T("Profile name (e.g. Work)") + '">' +
			'<button type="button" id="settings_profile_save">' + T("Save current profile") + '</button>' +
			'</div>' +
			'<div id="settings_profiles_list" class="settings_profiles_list"></div>';
		note.prepend(panel);

		function renderProfiles() {
			var list = panel.querySelector("#settings_profiles_list");
			var profiles = loadProfiles();
			list.innerHTML = "";
			if (!profiles.length) {
				list.innerHTML = '<p class="settings_profiles_empty">' + T("No profiles yet.") + '</p>';
				return;
			}
			profiles.forEach(function(p) {
				var row = document.createElement("div");
				row.className = "settings_profile_row";
				row.innerHTML =
					'<div class="settings_profile_meta"><strong></strong><span></span></div>' +
					'<div class="settings_profile_buttons">' +
					'<button type="button" class="apply">' + T("Apply") + '</button>' +
					'<button type="button" class="rename">' + T("Rename") + '</button>' +
					'<button type="button" class="delete">' + T("Delete") + '</button>' +
					'</div>';
				row.querySelector("strong").textContent = p.name || T("Unnamed");
				row.querySelector("span").textContent = new Date(p.updatedAt || p.createdAt || Date.now()).toLocaleString();
				row.querySelector(".apply").addEventListener("click", function() {
					var restoreUrl = new URL("/settings/restore/", window.location.origin);
					restoreUrl.search = p.encoded || "";
					window.location.assign(restoreUrl.href);
				});
				row.querySelector(".rename").addEventListener("click", function() {
					var next = window.prompt(T("Rename profile"), p.name || "");
					if (!next) return;
					p.name = next.trim();
					p.updatedAt = Date.now();
					saveProfiles(profiles);
					renderProfiles();
					refreshPaletteCommands();
				});
				row.querySelector(".delete").addEventListener("click", function() {
					if (!window.confirm(T("Delete profile \"{0}\"?", p.name || T("Unnamed")))) return;
					saveProfiles(profiles.filter(function(x) { return x.id !== p.id; }));
					renderProfiles();
					refreshPaletteCommands();
				});
				list.appendChild(row);
			});
		}

		panel.querySelector("#settings_profile_save").addEventListener("click", function() {
			var encoded = current ? (current.value || "") : "";
			if (!encoded) {
				window.alert(T("Could not read current settings blob on this page."));
				return;
			}
			var input = panel.querySelector("#settings_profile_name");
			var name = (input.value || "").trim() || T("Profile {0}", new Date().toLocaleTimeString(redlibeLanguage));
			var profiles = loadProfiles();
			var existing = profiles.find(function(x) { return x.name === name; });
			if (existing) {
				existing.encoded = encoded;
				existing.updatedAt = Date.now();
			} else {
				profiles.unshift({ id: "p_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8), name: name, encoded: encoded, createdAt: Date.now(), updatedAt: Date.now() });
			}
			saveProfiles(profiles);
			input.value = "";
			renderProfiles();
			refreshPaletteCommands();
		});

		renderProfiles();
	}

	/* ── Sidebar Init ────────────────────────────────────────── */
	function initSidebar() {
		// Always measure actual nav height and expose as CSS variable
		var nav = document.querySelector('nav');
		if (nav) {
			var navH = Math.round(nav.getBoundingClientRect().height);
			document.documentElement.style.setProperty('--nav-h', navH + 'px');
			// Correct body padding-top for fixed navbar (CSS fallback may overshoot)
			if (document.body.classList.contains('fixed_navbar')) {
				document.body.style.paddingTop = navH + 'px';
			}
		}

		var feeds = document.querySelector("nav #feeds");
		if (!feeds) return;
		var query = window.matchMedia("(min-width: 801px)");
		function updateSidebar() {
			feeds.open = query.matches;
			document.body.classList.toggle("has-sidebar", query.matches);
		}
		query.addEventListener("change", updateSidebar);
		updateSidebar();
	}

	function attachInlineFeedManage() {
		const joined = !!document.body.dataset.account;
		const notice = window.RedlibeLibrary.notice;
		const add = document.getElementById("add_feed_form");
		const input = document.getElementById("add_feed_input");
		const pending = new Set();
		async function change(sub, on, trigger) {
			if (!/^[a-zA-Z0-9_-]{1,32}$/.test(sub)) { notice(T("Enter a community name.")); return; }
			if (pending.has(sub)) return;
			pending.add(sub);
			trigger.disabled = true;
			try {
				const path = "/r/" + encodeURIComponent(sub) + (on ? "/subscribe" : "/unsubscribe");
				const response = await fetch(path, {method:"POST", headers:{"X-Redlibe-Action":"1"}, redirect:"error",
					body:new URLSearchParams({csrf_token:document.querySelector("#logout_form input[name=csrf_token]")?.value || ""})});
				if (response.status !== 204) throw new Error();
				const label = joined ? (on ? T("Joined on Reddit") : T("Join on Reddit")) : (on ? T("Following") : T("Follow"));
				document.querySelectorAll(".follow_form").forEach(form => {
					if (form.dataset.community.toLowerCase() !== sub.toLowerCase()) return;
					form.action = "/r/" + encodeURIComponent(sub) + (on ? "/unsubscribe" : "/subscribe");
					const btn = form.querySelector("button");
					btn.setAttribute("aria-pressed", String(on));
					btn.textContent = label;
				});
				let row;
				document.querySelectorAll(".feed_unsub_btn").forEach(btn => {
					if (btn.dataset.sub.toLowerCase() === sub.toLowerCase()) row = btn.closest(".feed_sub_row");
				});
				if (row && !on) row.remove();
				if (on && !row && add) {
					const wrap = document.createElement("span");
					wrap.className = "feed_sub_row";
					const link = document.createElement("a");
					link.href = "/r/" + sub;
					link.textContent = sub;
					const remove = document.createElement("button");
					remove.type = "button";
					remove.className = "feed_unsub_btn";
					remove.dataset.sub = sub;
					remove.setAttribute("aria-label",T("Unfollow {0}", sub));
					remove.textContent = "×";
					wrap.append(link,remove);
					document.getElementById("add_feed_panel").before(wrap);
				}
				if (input) input.value = "";
				document.querySelector(".feed_sync_hint")?.remove();
				notice(on ? (joined ? T("Added r/{0} on Reddit.", sub) : T("Added r/{0} in this browser.", sub)) : (joined ? T("Removed r/{0} on Reddit.", sub) : T("Removed r/{0} in this browser.", sub)), () => change(sub, !on, trigger));
			} catch (_) {
				notice(T("Couldn’t update r/{0}. Check the name and try again.", sub));
			} finally {
				pending.delete(sub);
				trigger.disabled = false;
			}
		}
		add?.addEventListener("submit", event => {
			event.preventDefault();
			change(input.value.trim().replace(/^\/?r\//i, ""), true, add.querySelector("button"));
		});
		document.addEventListener("click", event => {
			const button = event.target.closest(".feed_unsub_btn");
			if (!button) return;
			event.preventDefault();
			change(button.dataset.sub, false, button);
		});
		document.querySelectorAll(".follow_form").forEach(form => form.addEventListener("submit", event => {
			event.preventDefault();
			const btn = form.querySelector("button");
			change(form.dataset.community, btn.getAttribute("aria-pressed") !== "true", btn);
		}));
	}

	/* ── Layout Switcher ─────────────────────────────────────── */
	var LS_LAYOUT = "redlib_layout_v1";
	var LAYOUT_CLASSES = ["card", "clean", "compact", "wide"];

	function applyLayout(layout) {
		var body = document.body;
		LAYOUT_CLASSES.forEach(function(cls) { body.classList.remove(cls); });
		if (layout && layout !== "card") body.classList.add(layout);
		// Persist preference
		fetch("/settings/update/?layout=" + encodeURIComponent(layout) + "&redirect=%2F", {
			method: "GET", credentials: "same-origin"
		}).catch(function() {});
		// Update active button state
		document.querySelectorAll(".layout_btn").forEach(function(btn) {
			var isActive = btn.getAttribute("data-layout") === layout ||
				(layout === "card" && btn.getAttribute("data-layout") === "card");
			btn.classList.toggle("active", isActive);
		});
	}

	function attachLayoutSwitcher() {
		// Determine current layout from body classes
		var currentLayout = "card";
		LAYOUT_CLASSES.forEach(function(cls) {
			if (document.body.classList.contains(cls)) currentLayout = cls;
		});
		document.querySelectorAll(".layout_btn").forEach(function(btn) {
			var layout = btn.getAttribute("data-layout");
			if (layout === currentLayout || (currentLayout === "card" && layout === "card")) {
				btn.classList.add("active");
			}
			btn.addEventListener("click", function() { applyLayout(layout); });
		});
	}

	/* ── Post Read-Status Tracking ───────────────────────────── */
	var LS_SEEN = "redlib_seen_v1" + scope;
	var LS_READ = "redlib_read_v1" + scope;

	function loadSet(key) {
		try { return new Set(JSON.parse(localStorage.getItem(key) || "[]")); } catch(_) { return new Set(); }
	}

	function saveSet(key, set) {
		var arr = Array.from(set);
		if (arr.length > 3000) arr = arr.slice(-3000);
		try { localStorage.setItem(key, JSON.stringify(arr)); } catch (_) { /* Reading still works */ }
	}

	function attachPostStatus() {
		var posts = document.querySelectorAll(".post[data-post-id]");
		if (!posts.length) return;
		var seen = loadSet(LS_SEEN);
		var read = loadSet(LS_READ);
		var seenChanged = false;

		posts.forEach(function(post) {
			var id = post.getAttribute("data-post-id") || "";
			if (!id) return;

			if (read.has(id)) {
				post.classList.add("post-read");
			} else if (seen.has(id)) {
				post.classList.add("post-seen");
			} else {
				post.classList.add("post-new");
				seen.add(id);
				seenChanged = true;
			}

			// Mark as read when the post title link is clicked
			var titleLink = post.querySelector(".post_title a");
			if (titleLink) {
				titleLink.addEventListener("click", function() {
					read.add(id);
					post.classList.remove("post-new", "post-seen");
					post.classList.add("post-read");
					saveSet(LS_READ, read);
				}, { once: true });
			}
		});

		if (seenChanged) saveSet(LS_SEEN, seen);
	}

	/* ── Feed Filter Toggle ──────────────────────────────────── */
	function attachFeedFilter() {
		var btns = document.querySelectorAll("#feed_filter .filter_btn");
		if (!btns.length) return;

		btns.forEach(function(btn) {
			btn.addEventListener("click", function() {
				var filter = btn.getAttribute("data-filter");
				btns.forEach(function(b) { b.classList.toggle("active", b === btn); });
				var posts = document.querySelectorAll(".post");
				posts.forEach(function(post) {
					var visible = true;
					if (filter === "new") visible = post.classList.contains("post-new");
					else if (filter === "unseen") visible = post.classList.contains("post-new") || post.classList.contains("post-seen");
					post.style.display = visible ? "" : "none";
				});
			});
		});
	}

	/* ── Feed Card Click-to-Open ─────────────────────────────── */
	function attachFeedCardClick() {
		var container = document.getElementById("feed_items");
		if (!container) return;
		container.addEventListener("click", function(e) {
			// Ignore clicks on interactive elements
			if (e.target.closest("a, button, input, textarea, select, label, form, summary, details")) return;
			var card = e.target.closest(".feed_item[data-feed-open-url]");
			if (!card) return;
			var url = card.getAttribute("data-feed-open-url");
			openLocalUrl(url);
		});
		// Also set cursor on cards
		container.querySelectorAll(".feed_item[data-feed-open-url]").forEach(function(el) {
			el.style.cursor = "pointer";
		});
	}

	/* ── Reader Feed Keyboard Nav ────────────────────────────── */
	function attachFeedKeyNav() {
		var container = document.getElementById("feed_items");
		if (!container) return;

		var items = Array.from(container.querySelectorAll(".feed_item[data-feed-post-id]")).filter(el => !el.hidden);
		if (!items.length) return;

		var currentIdx = -1;

		function getCsrf() {
			return container.getAttribute("data-csrf") || "";
		}

		function focusItem(idx) {
			if (idx < 0 || idx >= items.length) return;
			currentIdx = idx;
			items[idx].scrollIntoView({ behavior: "smooth", block: "nearest" });
			items[idx].focus();
			items.forEach(function(el, i) { el.classList.toggle("feed_item_focused", i === idx); });
		}

		function visibleIdx() {
			// Find the first item whose top is at or below the viewport top
			var scrollY = window.scrollY || window.pageYOffset;
			var vpTop = scrollY + 60; // account for fixed nav
			var best = 0;
			for (var i = 0; i < items.length; i++) {
				if (items[i].getBoundingClientRect().top + scrollY >= vpTop) { best = i; break; }
				best = i;
			}
			return best;
		}

		document.addEventListener("keydown", function(e) {
			var t = e.target;
			if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
			// Only activate on feed pages
			if (!container || t.closest("button,a,summary") || e.altKey || e.metaKey || e.ctrlKey) return;

			if (e.key === "j") {
				e.preventDefault();
				var next = currentIdx < 0 ? visibleIdx() : Math.min(currentIdx + 1, items.length - 1);
				focusItem(next);
			} else if (e.key === "k") {
				e.preventDefault();
				var prev = currentIdx <= 0 ? 0 : currentIdx - 1;
				focusItem(prev);
			} else if (e.key === "o" || e.key === "Enter") {
				if (currentIdx < 0) return;
				var item = items[currentIdx];
				var openUrl = item.getAttribute("data-feed-open-url");
				openLocalUrl(openUrl);
			} else if (currentIdx >= 0 && ["r", "s", "a"].includes(e.key)) {
				const selectors = {r:'form[action^="/action/mark_"] button', s:".local_readlater_btn", a:".feed_archive_btn"};
				items[currentIdx].querySelector(selectors[e.key])?.click();
			}
		});
	}

	/* ── Scroll-to-Read (IntersectionObserver) ───────────────── */
	function attachScrollToRead() {
		var container = document.getElementById("feed_items");
		if (!container) return;
		if (!window.IntersectionObserver) return;

		var csrf = container.getAttribute("data-csrf") || "";
		if (!csrf) return; // local state not enabled

		var dwellTimers = {};
		var DWELL_MS = 2000;

		var observer = new IntersectionObserver(function(entries) {
			entries.forEach(function(entry) {
				var el = entry.target;
				var postId = el.getAttribute("data-feed-post-id");
				if (!postId) return;

				if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
					// Start dwell timer
					if (!dwellTimers[postId]) {
						dwellTimers[postId] = setTimeout(function() {
							delete dwellTimers[postId];
							if (!el.classList.contains("feed_item_read")) {
								fetch("/action/mark_read", {
									method: "POST",
									headers: { "Content-Type": "application/x-www-form-urlencoded" },
									body: "csrf=" + encodeURIComponent(csrf) + "&post_id=" + encodeURIComponent(postId),
									credentials: "same-origin"
								}).catch(function() {});
								el.classList.add("feed_item_read");
								el.classList.remove("feed_item_unread");
							}
						}, DWELL_MS);
					}
				} else {
					// Cancel dwell timer
					if (dwellTimers[postId]) {
						clearTimeout(dwellTimers[postId]);
						delete dwellTimers[postId];
					}
				}
			});
		}, { threshold: 0.5 });

		container.querySelectorAll(".feed_item[data-feed-post-id]").forEach(function(el) {
			observer.observe(el);
		});
	}

	/* ── Reader Nav Badge ─────────────────────────────────────── */
	function attachReaderBadge() {
		var link = document.getElementById("reader_link");
		if (!link) return;
		fetch("/api/reader/unread_count", { credentials: "same-origin" })
			.then(function(r) { return r.json(); })
			.then(function(data) {
				var count = data && data.count ? data.count : 0;
				if (count <= 0) return;
				var badge = document.createElement("span");
				badge.className = "reader_nav_badge";
				badge.textContent = count > 99 ? "99+" : String(count);
				link.appendChild(badge);
			})
			.catch(function() {});
	}

	/* ── Client-side feed search ─────────────────────────────── */
	function attachFeedSearch() {
		var header = document.getElementById("reader_header");
		var feedItems = document.getElementById("feed_items");
		if (!header || !feedItems) return;

		var wrap = document.createElement("div");
		wrap.className = "feed_search_wrap";
		var input = document.createElement("input");
		input.type = "search";
		input.placeholder = T("Filter posts… (/)");
		input.className = "feed_search_input";
		input.setAttribute("aria-label", T("Filter posts"));
		wrap.appendChild(input);
		header.appendChild(wrap);

		var items = feedItems.querySelectorAll(".feed_item[data-feed-post-id]");

		function filterFeed() {
			var q = input.value.trim().toLowerCase();
			items.forEach(function(item) {
				if (!q) { item.style.display = ""; return; }
				var titleEl = item.querySelector(".feed_item_title");
				var subEl = item.querySelector(".feed_sub");
				var text = ((titleEl ? titleEl.textContent : "") + " " + (subEl ? subEl.textContent : "")).toLowerCase();
				item.style.display = text.includes(q) ? "" : "none";
			});
		}

		input.addEventListener("input", filterFeed);

		// "/" key focuses the search input
		document.addEventListener("keydown", function(e) {
			if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
			if (e.key === "/") {
				e.preventDefault();
				input.focus();
				input.select();
			} else if (e.key === "Escape" && document.activeElement === input) {
				input.value = "";
				filterFeed();
				input.blur();
			}
		});
	}

	/* ── Inbox unread badge for logged-in users ──────────────── */
	function attachInboxBadge() {
		var userMenu = document.getElementById("logged_in_user");
		if (!userMenu) return; // not logged in
		fetch("/api/v1/me", { credentials: "same-origin" })
			.then(function(r) { return r.ok ? r.json() : null; })
			.then(function(data) {
				if (!data || (data.name || data.data?.name) !== document.body.dataset.account) return;
				var has_mail = data.has_mail || (data.data && data.data.has_mail);
				var count = data.inbox_count || (data.data && data.data.inbox_count) || 0;
				if (!has_mail && count <= 0) return;
				var badge = document.createElement("span");
				badge.className = "inbox_nav_badge";
				badge.textContent = count > 0 ? (count > 99 ? "99+" : String(count)) : "●";
				badge.setAttribute("aria-label", count > 0 ? T("{0} unread messages", count) : T("Unread messages"));
				const inbox = document.querySelector('[data-tab="inbox"]');
				(inbox || userMenu).appendChild(badge);
			})
			.catch(function() {});
	}

	/* ── Media type checkbox → hidden field sync ─────────────── */
	function attachMediaTypeSync() {
		document.querySelectorAll(".form_check_group[id$='_media_types']").forEach(function(group) {
			var hiddenId = group.id + "_val";
			var hidden = document.getElementById(hiddenId);
			if (!hidden) return;
			function sync() {
				var checked = [];
				group.querySelectorAll(".media_type_cb:checked").forEach(function(cb) { checked.push(cb.value); });
				hidden.value = checked.join(",");
			}
			group.querySelectorAll(".media_type_cb").forEach(function(cb) {
				cb.addEventListener("change", sync);
			});
		});
	}

	function init() {
		attachGlobalKeyboard();
		attachCommentPower();
		attachMediaFallbacks();
		attachSettingsProfiles();
		refreshPaletteCommands();
		initSidebar();
		attachInlineFeedManage();
		attachLayoutSwitcher();
		if (document.body.dataset.history !== "off") attachPostStatus();
		attachFeedFilter();
		attachFeedCardClick();
		attachFeedKeyNav();
		if (document.body.dataset.history !== "off") attachScrollToRead();
		attachReaderBadge();
		attachInboxBadge();
		attachMediaTypeSync();
		attachFeedSearch();
	}

	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
	else init();
})();
