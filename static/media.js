(function () {
	"use strict";
	const notice = window.RedlibeLibrary.notice;
	for (const button of document.querySelectorAll(".share-discussion")) {
		const path = button.dataset.path;
		if (!/^\/(?:r\/[^/?#]+\/)?comments\/[a-z0-9]+(?:\/|$)/i.test(path) || path.includes("\\")) continue;
		const url = new URL(path.split("?")[0], "https://www.reddit.com").href;
		button.hidden = false;
		button.addEventListener("click", async () => {
			try {
				if (navigator.share) return await navigator.share({url});
				await navigator.clipboard.writeText(url);
				notice(T("Reddit link copied."));
			} catch (e) {
				if (e.name !== "AbortError") prompt(T("Copy the Reddit link"), url);
			}
		});
	}
	if (typeof HTMLDialogElement === "undefined" || !HTMLDialogElement.prototype.showModal) return;
	const selector = "a.post_media_image, .gallery figure > a";
	const dialog = document.createElement("dialog");
	dialog.id = "media-viewer";
	dialog.setAttribute("aria-label", T("Image viewer"));
	dialog.innerHTML = '<div class="media-controls"><button data-do="prev">' + T("Previous") + '</button><button data-do="next">' + T("Next") + '</button><button data-do="zoom">' + T("Zoom in") + '</button><button data-do="close" autofocus>' + T("Close") + '</button></div>' +
		'<div class="media-stage" tabindex="0" role="region" aria-label="' + T("Image") + '"><img alt=""></div><p role="status"></p>';
	const stage = dialog.querySelector(".media-stage");
	const image = dialog.querySelector("img");
	const caption = dialog.querySelector("p");
	const control = name => dialog.querySelector('[data-do="' + name + '"]');
	let links = [], at = 0, opener, zoomed = false;
	function zoom(value) {
		zoomed = value;
		stage.classList.toggle("zoomed", value);
		control("zoom").textContent = value ? T("Fit image") : T("Zoom in");
		stage.scrollTo(0, 0);
	}
	function show(i) {
		if (!links[i]) return;
		at = i;
		const link = links[i];
		const description = link.closest("figure")?.querySelector("figcaption p")?.textContent.trim();
		image.alt = description || link.closest(".post")?.dataset.postTitle || T("Post image");
		image.src = link.href;
		zoom(false);
		caption.textContent = T("{0} of {1}", at + 1, links.length) + (description ? " · " + description : "");
		control("prev").hidden = control("next").hidden = links.length === 1;
		control("prev").disabled = at === 0;
		control("next").disabled = at + 1 === links.length;
	}
	function local(el) { return el.origin === location.origin && el.pathname.startsWith("/"); }
	document.addEventListener("click", e => {
		if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
		const link = e.target.closest(selector);
		if (!link || !local(link)) return;
		e.preventDefault();
		if (link.closest(".post_blurred") && !confirm(T("Reveal this blurred image?"))) return;
		opener = link;
		const gallery = link.closest(".gallery");
		links = gallery ? Array.from(gallery.querySelectorAll("figure > a")).filter(local) : [link];
		if (!dialog.isConnected) document.body.append(dialog);
		dialog.showModal();
		show(links.indexOf(link));
	});
	control("prev").onclick = () => show(at - 1);
	control("next").onclick = () => show(at + 1);
	control("zoom").onclick = () => zoom(!zoomed);
	control("close").onclick = () => dialog.close();
	image.onerror = () => caption.textContent = T("This image couldn’t load. Check your connection.");
	image.onclick = () => zoom(!zoomed);
	dialog.onkeydown = e => {
		if (zoomed || !["ArrowLeft","ArrowRight"].includes(e.key)) return;
		e.stopPropagation();
		e.preventDefault();
		show(at + (e.key === "ArrowRight" ? 1 : -1));
	};
	dialog.onclose = () => {
		image.removeAttribute("src");
		links = [];
		opener?.focus({preventScroll:true});
	};
})();
