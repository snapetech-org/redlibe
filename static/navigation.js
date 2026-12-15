// Optional translations are limited to the navigation, search and first reading steps.
// Leave the document language intact for the settings and editors that remain English.
(function () {
	"use strict";
	const translations = {
		"Home": ["Accueil","Inicio","الرئيسية"],
		"Explore": ["Explorer","Explorar","استكشف"],
		"Saved": ["Enregistrés","Guardados","المحفوظات"],
		"Inbox": ["Messages","Buzón","الوارد"],
		"You": ["Vous","Tú","حسابك"],
		"Sign in": ["Connexion","Entrar","دخول"],
		"Feeds": ["Fils","Listas","القوائم"],
		"Search": ["Rechercher","Buscar","بحث"],
		"Search communities and posts": ["Rechercher des communautés et des publications","Buscar comunidades y publicaciones","ابحث عن مجتمعات ومنشورات"],
		"Find a community": ["Trouver une communauté","Buscar una comunidad","ابحث عن مجتمع"],
		"Popular discussions": ["Discussions populaires","Conversaciones populares","نقاشات رائجة"],
		"Follow a community to make this feed your own.": ["Suivez une communauté pour personnaliser votre accueil.","Sigue una comunidad para personalizar tu inicio.","تابع مجتمعًا لتخصيص صفحتك الرئيسية."],
		"Find more communities": ["Découvrir des communautés","Más comunidades","اكتشف مجتمعات أخرى"],
		"Latest": ["Récentes","Recientes","الأحدث"],
		"Catch up": ["En bref","Resumen","الموجز"],
		"Following": ["Abonnements","Siguiendo","تتابع"],
		"Search for a topic or paste a Reddit link.": ["Recherchez un sujet ou collez un lien Reddit.","Busca un tema o pega un enlace de Reddit.","ابحث عن موضوع أو الصق رابط ريديت."],
		"Try gardening": ["Exemple : jardinage","Prueba con jardinería","مثلًا، البستنة"],
		"Follow": ["Suivre","Seguir","متابعة"],
		"Join on Reddit": ["Rejoindre sur Reddit","Unirse en Reddit","انضم على ريديت"],
		"Joined on Reddit": ["Membre sur Reddit","Miembro en Reddit","عضو على ريديت"],
		"Hot": ["Populaires","Destacados","رائج"],
		"New": ["Récents","Nuevos","جديد"],
		"Top": ["Les mieux notés","Mejores","الأفضل"],
		"Rising": ["En hausse","En alza","صاعد"],
		"Save": ["Enregistrer","Guardar","حفظ"],
		"Share": ["Partager","Compartir","مشاركة"],
		"Tag": ["Étiquette","Etiqueta","وسم"],
		"On this device": ["Sur cet appareil","En este dispositivo","على هذا الجهاز"],
		"This server": ["Sur ce serveur","Este servidor","هذا الخادم"],
		"Search saved posts": ["Rechercher dans les enregistrements","Buscar en guardados","ابحث في المحفوظات"],
		"Title, community or tag": ["Titre, communauté ou étiquette","Título, comunidad o etiqueta","العنوان أو المجتمع أو الوسم"]
	};
	const picker = document.getElementById("navigation_language");
	const key = "redlibe_nav_language";
	let lang = "en";
	try { lang = localStorage.getItem(key) || "en"; } catch (_) {}
	if (!["fr","es","ar","en"].includes(lang)) lang = "en";
	if (picker) {
		picker.parentElement.hidden = false;
		picker.value = lang;
		picker.addEventListener("change", () => {
			try {
				localStorage.setItem(key,picker.value);
				location.reload();
			} catch (_) {
				picker.value = lang;
				window.RedlibeLibrary.notice("This browser couldn’t save your language.");
			}
		});
	}
	const index = ["fr","es","ar"].indexOf(lang);
	if (index < 0) return;
	const text = key => translations[key]?.[index] || key;
	function translate(el, label) {
		if (text(label) === label) return;
		el.lang = lang;
		el.dir = lang === "ar" ? "rtl" : "ltr";
		el.textContent = label === "Saved" && el.classList.contains("local_readlater_btn")
			? ["Enregistré","Guardado","محفوظ"][index] : text(label);
	}
	window.redlibeLabel = translate;
	const navigation = document.querySelector(".destinations");
	if (navigation) navigation.dir = lang === "ar" ? "rtl" : "ltr";
	for (const el of document.querySelectorAll(".destinations a,#login_link,#feeds>summary,#feed_list>a,.home_intro>*,.home_intro + #sort a,.home_modes a,.explore>h1,.explore>p,.explore>h2,#topic-search button,.follow_btn,.post_local_tools button,#settings h1,#library>h1,#library>label,.source_tabs button")) {
		if (!el.children.length) translate(el,el.textContent.trim());
	}
	for (const el of document.querySelectorAll("#topic-search input,#searchbox input,#searchbox button,#saved-query")) {
		for (const attr of ["placeholder","aria-label"]) if (el.hasAttribute(attr)) el.setAttribute(attr,text(el.getAttribute(attr)));
		el.lang = lang;
		if (el.type === "search" || el.type === "text") el.dir = "auto";
	}
})();
