(function() {
	var search = document.getElementById("settings_search");
	var container = document.getElementById("settings");
	if (!search || !container) return;

	function filter() {
		var q = (search.value || "").trim().toLowerCase();
		container.querySelectorAll("fieldset").forEach(function(fs) {
			var legend = (fs.querySelector("legend") && fs.querySelector("legend").textContent) || "";
			var groups = fs.querySelectorAll(".prefs-group");
			var anyVisible = false;
			groups.forEach(function(grp) {
				var label = grp.textContent || "";
				var match = !q || legend.toLowerCase().indexOf(q) >= 0 || label.toLowerCase().indexOf(q) >= 0;
				grp.style.display = match ? "" : "none";
				if (match) anyVisible = true;
			});
			fs.style.display = anyVisible ? "" : "none";
			const panel = fs.closest("details.settings_section");
			if (panel) {
				panel.hidden = !anyVisible;
				if (q && anyVisible) panel.open = true;
			}
		});
	}

	search.addEventListener("input", filter);
	search.addEventListener("search", filter);
})();

(function() {
	var select = document.getElementById("theme");
	var grid = document.getElementById("theme_grid");
	if (!select || !grid) return;

	var quick = document.querySelector(".theme_defaults");
	if (quick) {
		quick.hidden = false;
		select.hidden = true;
	}
	const detailed = document.querySelectorAll("#settings form[action='/settings'] fieldset");
	detailed.forEach((fs,index) => {
		if (index < 2) return;
		const section = document.createElement("details"), summary = document.createElement("summary");
		section.className = "settings_section";
		summary.textContent = fs.querySelector("legend").textContent;
		fs.before(section);
		section.append(summary,fs);
	});
	let view = "all";
	const star = document.getElementById("theme_favorite_toggle");
	function read(group) {
		try {
			const rows = JSON.parse(localStorage.getItem("redlibe_themes_" + group) || "[]");
			return Array.isArray(rows) ? rows : [];
		} catch (_) { return []; }
	}
	function store(group, rows) {
		try { localStorage.setItem("redlibe_themes_" + group,JSON.stringify(rows)); }
		catch (_) { document.getElementById("device_status").textContent=T("Theme history is unavailable in this browser."); }
	}
	function filterThemes() {
		const names = read(view);
		let count = 0;
		for (const tile of grid.querySelectorAll(".theme_tile")) {
			tile.hidden = view !== "all" && !names.includes(tile.dataset.themeName);
			if (!tile.hidden) count++;
			tile.style.order = view === "recent" ? names.indexOf(tile.dataset.themeName) : 0;
		}
		document.getElementById("theme_empty").hidden = count > 0;
		const on = read("favorites").includes(select.value);
		star.textContent = on ? T("Unstar selected") : T("Star selected");
		star.setAttribute("aria-pressed",String(on));
		document.querySelectorAll("[data-theme-view]").forEach(b => {
			b.setAttribute("aria-pressed",String(b.dataset.themeView === view));
			b.classList.toggle("selected",b.dataset.themeView === view);
		});
	}
	star.onclick = () => {
		const list = read("favorites"), theme=select.value;
		store("favorites",list.includes(theme) ? list.filter(t=>t!==theme) : [...list,theme]);
		filterThemes();
	};
	document.querySelectorAll("[data-theme-view]").forEach(b => b.onclick=()=>{view=b.dataset.themeView;filterThemes();});
	document.querySelectorAll("[data-quick-theme]").forEach(b=>b.onclick=()=> {
		select.value=b.dataset.quickTheme;
		select.dispatchEvent(new Event("change",{bubbles:true}));
	});
	var themeValues = Array.prototype.map.call(select.options || [], function(opt) {
		return opt && opt.value ? opt.value : "";
	}).filter(function(value, index, arr) {
		return value && value !== "system" && arr.indexOf(value) === index;
	});

	function prettyThemeName(value) {
		if (!value) return "";
		return value
			.replace(/([a-z])([A-Z])/g, "$1 $2")
			.replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
			.replace(/[-_]+/g, " ")
			.replace(/\b\w/g, function(c) { return c.toUpperCase(); });
	}

	function applyThemePreview(value) {
		var body = document.body;
		if (!body) return;
		themeValues.forEach(function(themeName) {
			body.classList.remove(themeName);
		});
		if (value && value !== "system") {
			body.classList.add(value);
		}
	}

	function syncThemeSelection() {
		var value = select.value || "system";
		applyThemePreview(value);
		if (document.body.dataset.history !== "off") store("recent",[value,...read("recent").filter(t=>t!==value)].slice(0,8));
		document.querySelectorAll("[data-quick-theme]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.quickTheme===value)));
		filterThemes();
		grid.querySelectorAll(".theme_tile").forEach(function(tile) {
			var selected = (tile.getAttribute("data-theme-name") || "") === value;
			tile.classList.toggle("selected", selected);
			tile.setAttribute("aria-pressed", selected ? "true" : "false");
		});
	}

	grid.querySelectorAll(".theme_tile").forEach(function(tile) {
		var label = tile.querySelector(".theme_tile_label");
		if (label) label.textContent = prettyThemeName(label.textContent);
		tile.addEventListener("click", function() {
			var theme = tile.getAttribute("data-theme-name") || "";
			if (!theme) return;
			select.value = theme;
			syncThemeSelection();
			select.dispatchEvent(new Event("change", { bubbles: true }));

		});
		tile.addEventListener("mouseenter", function() {
			applyThemePreview(tile.getAttribute("data-theme-name") || "system");
		});
		tile.addEventListener("mouseleave", function() {
			applyThemePreview(select.value || "system");
		});
	});

	select.addEventListener("change", syncThemeSelection);
	syncThemeSelection();
})();
