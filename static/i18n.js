// Served by /i18n.js after the visitor's messages. English text is the message key.
window.T = (key, ...values) =>
	(window.redlibeMessages[key] || key).replace(/\{(\d)\}/g, (slot, i) => i in values ? String(values[i]) : slot);
(() => {
	"use strict";
	// The offline page is a fixed document, so its text is filled in here.
	for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = window.T(el.textContent.trim());
	for (const el of document.querySelectorAll("[data-i18n-label]")) el.setAttribute("aria-label", window.T(el.getAttribute("aria-label")));
	if (document.querySelector("[data-i18n]")) {
		document.documentElement.lang = window.redlibeLanguage;
		document.documentElement.dir = ["ar", "fa", "he"].includes(window.redlibeLanguage) ? "rtl" : "ltr";
	}
	// Carry over the choice made with the earlier navigation-only picker.
	try {
		const saved = localStorage.getItem("redlibe_nav_language");
		if (!saved) return;
		localStorage.removeItem("redlibe_nav_language");
		if (!["en", "fr", "es", "ar"].includes(saved) || saved === window.redlibeLanguage) return;
		fetch("/settings/update/?language=" + saved, {redirect:"manual"}).then(() => location.reload());
	} catch (_) {}
})();
