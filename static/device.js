(function () {
	"use strict";
	const byId = id => document.getElementById(id);
	const message = text => {
		if (byId("device_status")) byId("device_status").textContent = text;
		else window.RedlibeLibrary.notice(text);
	};
	async function clearOffline() {
		if ("serviceWorker" in navigator) {
			const registration = await navigator.serviceWorker.getRegistration("/");
			const worker = registration && (registration.active || registration.installing || registration.waiting);
			if (worker && new URL(worker.scriptURL).pathname === "/sw.js") await registration.unregister();
		}
		if ("caches" in window) {
			for (const k of await caches.keys()) if (k.startsWith("redlibe-shell-") || k==="redlib-static-v1") await caches.delete(k);
		}
	}
	async function offline() {
		if (document.body.dataset.offline !== "on") {
			if (document.body.dataset.offline === "off") await clearOffline();
			return;
		}
		if (!window.isSecureContext || !("serviceWorker" in navigator)) {
			message(T("Offline access needs a secure connection and service worker support."));
			return;
		}
		const registration = await navigator.serviceWorker.register("/sw.js",{scope:"/",updateViaCache:"none"});
		if (registration.installing) registration.installing.addEventListener("statechange", event=>{
			if (event.target.state === "redundant") message(T("Offline setup failed. Reconnect and try again."));
		});
		await navigator.serviceWorker.ready;
		if (byId("device_status")) message(T("Offline guest bookmarks are ready."));
	}
	offline().catch(()=>message(T("Offline setup failed. Check storage permissions and try again.")));
	byId("clear_offline_cache_btn")?.addEventListener("click",async()=>{
		try {
			await clearOffline();
			byId("enable_offline").checked = false;
			byId("enable_offline").form.requestSubmit();
		} catch (_) { message(T("Couldn’t clear offline files. Check browser permissions.")); }
	});
	let install;
	window.addEventListener("beforeinstallprompt", e=>{ e.preventDefault(); install=e; });
	byId("install-app")?.addEventListener("click",async()=>{
		if (install) { await install.prompt(); install=null; }
		else message(T("Use your browser’s Install app or Add to Home Screen command. On iPhone or iPad, open Share in Safari."));
	});
	const profile = document.body.dataset.account;
	const suffix = profile ? ":" + profile : "";
	function clearActivity() {
		for (const key of ["redlib_seen_v1"+suffix, "redlib_read_v1"+suffix, "redlibe_last_visit"+suffix, "redlibe_themes_recent"]) localStorage.removeItem(key);
	}
	byId("clear_activity")?.addEventListener("click",async()=>{
		try {
			if (!confirm(T("Clear recent searches and reading history for this profile, including Reader on this server? Bookmarks and mutes will stay."))) return;
			clearActivity();
			const response=await fetch("/settings/clear-history",{method:"POST",headers:{
				"X-Redlibe-Action":"1", "X-CSRF-Token":document.querySelector("#logout_form input[name=csrf_token]")?.value || ""
			}});
			if (!response.ok) throw new Error();
			message(T("Reading history cleared for this profile. Bookmarks are unchanged."));
		} catch (_) { message(T("Couldn’t clear all activity. Check browser permissions.")); }
	});
	for (const form of document.querySelectorAll('form[action="/logout"],form[action="/auth/switch"]')) {
		form.addEventListener("submit", e=>{
			if(form.getAttribute("action") !== "/logout" && !e.submitter?.getAttribute("formaction")) return;
			const user = form.elements.namedItem("username")?.value || profile;
			try {
				for (const key of Object.keys(sessionStorage)) if (key.startsWith("redlibe-draft:"+user+":")) sessionStorage.removeItem(key);
			} catch (_) {}
		});
	}
	window.addEventListener("pageshow", e => { if (e.persisted && profile) location.reload(); });
	// Visit times stay on-device. Only a visit to Catch up resets its boundary.
	if (document.body.dataset.history !== "off") {
		const container = byId("feed_items");
		if (container?.dataset.mode === "catchup" && !container.dataset.csrf) {
			try {
				const key="redlibe_last_visit"+suffix;
				const prev=Number(localStorage.getItem(key));
				const rows=Array.from(container.querySelectorAll("[data-created]"));
				const unread=rows.filter(row=>Number(row.dataset.created)>prev);
				if(prev && rows.length){
					const text=document.createElement("p");
					text.className="since-visit";
					text.textContent=T("{0} new since {1}", unread.length, new Date(prev*1000).toLocaleString(redlibeLanguage));
					container.before(text);
					for(const row of unread) row.classList.add("new_since_visit");
				}
				if(rows.length && !new URLSearchParams(location.search).has("after")) localStorage.setItem(key,String(Math.floor(Date.now()/1000)));
			} catch (_) {}
		}
		const thread = document.querySelector(".post.highlighted[data-post-id]");
		if (thread) fetch("/mark-read",{method:"POST",body:new URLSearchParams({ids:thread.dataset.postId})}).catch(()=>{});
	}
})();
