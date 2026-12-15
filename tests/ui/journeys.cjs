// Run against the disposable fixture servers started by the UI test harness.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
(async () => {
	const browser = await chromium.launch({executablePath:process.env.CHROME || undefined});
	const errors = [];
	const snapshots = process.env.SNAPSHOTS;
	let p;
	const url = (n, path) => "http://127.0.0.1:1856" + n + path;
	const thread = "/r/gardening/comments/plant1/winter_basil/";
	async function open(port,path) {
		const response = await p.goto(url(port,path));
		assert(response.ok(), String(response.status()) + " " + p.url());
	}
	async function page() {
		const ctx = await browser.newContext({viewport:{width:390,height:844}});
		await ctx.route("**/*",route=>{
			const u = new URL(route.request().url());
			if(u.hostname !== "127.0.0.1" || ["/commits.atom","/instances.json"].includes(u.pathname)) return route.abort();
			return route.continue({headers:{...route.request().headers(),"accept-encoding":"identity"}});
		});
		const t = await ctx.newPage();
		t.setDefaultTimeout(4500);
		t.on("pageerror",e=>errors.push(e.message));
		t.on("console",m=>{if(m.type()==="error" && /Content Security Policy|Refused to execute/.test(m.text())) errors.push(m.text())});
		p=t;
	}
	async function shot(id) {
		if(snapshots) await p.screenshot({path:snapshots+"/"+id+".png"});
	}
	const el = s=>p.locator(s).first();
	const click = s=>el(s).click();
	const visible = async s=>assert(await el(s).isVisible(),s+" not visible");
	const width = async () => await p.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]);
	async function follows() {
		await open(2,"/reader/my-subs");
		assert.equal(new URL(p.url()).pathname,"/explore");
		await el("#topic-search input").fill("gardening");
		await click("#topic-search button");
		await p.waitForURL("**/search?q=gardening");
		await shot("results");
		await visible(".community_match .follow_btn");
		await click(".follow_btn");
		await p.waitForSelector('.follow_btn[aria-pressed=true]');
		await click('[data-tab="home"]');
		await p.waitForURL(url(2,"/"));
		await visible(".home_modes");
	}
	try {
		await page();
		await open(1,"/login?return_to=%2Fr%2Fgardening");
		await visible('form[action="/login/reddit"]');
		assert.equal(await p.locator('[action*="import"]').count(),0);
		for (const kind of ["local","ssh"]) {
			const resp = await p.request.post(url(1,"/login/"+kind+"-import"));
			assert.equal(resp.status(),404);
		}
		// Intercept the authorization page before any traffic leaves the browser.
		const login = await p.request.post(url(1,"/login/reddit"),{form:{return_to:"/saved?from=reply"},maxRedirects:0});
		const consent = new URL(login.headers().location);
		assert.equal(consent.origin,"https://www.reddit.com");
		assert(consent.searchParams.get("scope").includes("edit"));
		assert(!consent.searchParams.get("scope").includes("report"));
		const cancel = await p.request.get(url(1,"/auth/callback?error=access_denied&state="+consent.searchParams.get("state")),{maxRedirects:0});
		assert.equal(cancel.headers().location,"/saved?from=reply");
		const extra = await p.request.post(url(1,"/login/reddit"),{form:{safety:"on"},maxRedirects:0});
		assert.match(new URL(extra.headers().location).searchParams.get("scope"),/report account/);
		assert.equal((await p.request.get(url(4,"/"))).status(),503);
		await open(4,"/saved");
		await open(4,"/settings");
		console.log("Login, cancelled consent, disabled import routes and missing provider passed");
		await open(2,"/");
		await shot("phone");
		await visible("#login_link");
		await visible(".destinations");
		for (const w of [320,360,390,768,800,801,820,1024,1280,1440]) {
			await p.setViewportSize({width:w,height:844});
			if(w===1280) await shot("desktop");
			const [view,doc]=await width();
			if(doc>view) errors.push("Home width "+view+" -> "+doc);
			if(w>800){
				const box=await el("#add_feed_btn").boundingBox();
				if(!box||box.x<0) errors.push("Offscreen add at "+w);
			}
		}
		console.log("Navigation",errors);
		await p.setViewportSize({width:390,height:844});
		await el("#searchbox input").fill("gardening");
		await el("#searchbox input").press("Enter");
		await p.waitForURL("**/search?q=gardening");
		await follows();
		await click(".local_readlater_btn");
		await open(2,thread);
		await shot("thread");
		assert.equal(await el(".local_readlater_btn").innerText(),"Saved");
		await click('a[href*="reader=1"]');
		await click(".reader_mode_bar a");
		await p.waitForURL(url(2,thread));
		await open(2,"/reader/my-subs?preset=catchup&clusters=on");
		await shot("catchup");
		assert.equal(await p.locator('form[action="/action/save"]').count(),0);
		await visible(".feed_item .local_readlater_btn");
		await click('[data-tab="saved"]');
		await p.waitForURL(url(2,"/saved"));
		await shot("library");
		assert.equal(await p.locator("#saved-list article").count(),1);
		console.log("Global search, empty reader, follow, save across surfaces and reader exit passed");
		await p.evaluate(()=>{
			localStorage.clear();
			const items=Array.from({length:400},(_,i)=>({permalink:"/r/gardening/comments/p"+i+"/test/",id:"t3_p"+i,title:"Post "+i,tags:["one"],savedAt:400-i}));
			items.push({...items[0],id:items[0].permalink,tags:["two"],savedAt:1});
			localStorage.setItem("redlib_power_readlater_v1",JSON.stringify(items));
		});
		await p.reload();await p.reload();
		assert.equal(await p.locator("#saved-list article").count(),400);
		await el("#saved-query").fill("Post 399");
		assert.equal(await p.locator("#saved-list article").count(),1);
		await el("#saved-query").fill("two");
		assert.match(await el("#saved-list article").innerText(),/one · two/);
		assert.equal(await p.evaluate(()=>JSON.parse(localStorage.redlib_power_readlater_v1).length),401);
		await p.evaluate(()=>{Storage.prototype.setItem=()=>{throw new Error("quota")}});
		await click("#saved-list article button:last-child");
		assert.match(await el("#app-notice").innerText(),/space/);
		assert.equal(await p.locator("#saved-list article").count(),1);
		console.log("400 bookmarks, repeated migration, tags, original preservation, search and storage refusal passed");
		await page();
		await open(2,"/");
		await click("#feeds > summary");await click("#add_feed_btn");
		await el("#add_feed_input").fill("random");
		await click("#add_feed_form button");
		await p.waitForSelector("#app-notice:not([hidden])");
		assert.equal(await p.locator(".feed_sub_row").count(),0);
		await page();
		await open(3,thread);
		await shot("signed");
		await p.evaluate(() => {
			Object.defineProperty(navigator, "share", {value: async ({url}) => window.shared = url});
		});
		await click(".post .discussion_tools summary");
		await click(".post .share-discussion");
		assert.equal(await p.evaluate(() => window.shared), "https://www.reddit.com" + thread);
		await click('.post .discussion_tools details summary');
		await el('.post form[action="/report"] input[name=reason]').fill("Test only");
		p.once("dialog", d=>d.accept());
		await click('.post form[action="/report"] button');
		await p.waitForSelector('.post form[action="/report"] [role=alert]');
		await click(".post .discussion_tools summary");
		await p.evaluate(()=>{
			const g = document.createElement("div");
			g.className = "gallery";
			g.innerHTML = ["Basil", "Thyme"].map(name=>'<figure><a href="/logo.png"><img src="/logo.png" alt="'+name+'"></a><figcaption><p>'+name+'</p></figcaption></figure>').join("");
			document.querySelector(".post").append(g);
		});
		await click(".gallery a");
		await visible("#media-viewer");
		await p.keyboard.press("ArrowRight");
		assert.match(await el("#media-viewer p").innerText(),/Thyme/);
		await click("#media-viewer [data-do=zoom]");
		await visible("#media-viewer .zoomed");
		await p.keyboard.press("Escape");
		await p.waitForSelector("#media-viewer", {state:"hidden"});
		assert(await el(".gallery a").evaluate(a => a === document.activeElement));
		console.log("Share, declined report, gallery captions, zoom, keyboard and focus return passed");
		const stale = await p.request.post(url(3,"/r/gardening/subscribe"),{form:{csrf_token:"not-this-session"},headers:{"X-Redlibe-Action":"1"}});
		assert.equal(stale.status(),422);
		assert.match(await stale.text(),/session has changed/);
		await click("#reply_to_post_btn");
		await visible("#reply-to-post textarea");
		await click(".comment .reply_btn");
		await visible(".comment .reply_form textarea");
		assert.equal(await el(".edit_comment_details textarea").inputValue(),"Mine prefers **morning light**");
		await el("#reply-to-post textarea").fill("Test draft");
		await click("#reply-to-post .submit");
		await p.waitForSelector("#reply-to-post [role=alert]");
		await p.reload();
		assert.equal(await el("#reply-to-post textarea").inputValue(),"Test draft");
		await visible(".vote_form button");
		await click(".vote_form button");
		await p.waitForSelector(".vote_form [role=alert]");
		assert.equal(await el(".vote_form button").getAttribute("aria-pressed"),"false");
		await open(3,"/r/gardening/comments/locked/test/");
		await visible(".thread_status");
		assert.equal(await p.locator(".reply_form").count(),0);
		await open(3,"/r/gardening/submit");
		await el("#kind").selectOption("link");
		await visible("#url");
		assert(await el("#url").evaluate(i=>i.required));
		console.log("Rejected follow, reply, Markdown, draft restoration, rejected vote and link field passed");
		await p.context().addCookies([{name:"reddit_subscriptions",value:"gardening",url:url(3,"/")}]);
		await open(3,"/reader/my-subs?lens=research&preset=deepdives&filter=unread");
		await click('form[action="/action/save"] button');
		await p.waitForLoadState("load");
		assert.match(p.url(),/preset=deepdives&filter=unread/);
		await open(3,"/saved");
		await click('[data-source="server"]');
		await p.waitForSelector("#saved-list article");
		console.log("Server saved list and Reader return location passed");
		await page();
		await open(2,"/settings");
		await shot("settings");
		assert.deepEqual(await width(), [390,390]);
		await click("#more_themes summary");
		await click("#theme_favorite_toggle");
		await click('[data-theme-view="favorites"]');
		assert.equal(await p.locator(".theme_tile:visible").count(),1);
		await click('[data-quick-theme="dark"]');
		assert(await p.locator("body.dark").count());
		await el("#settings_search").fill("offline");
		await el("#enable_offline").check();
		await click("#save");
		await p.waitForFunction(()=>document.body.dataset.offline==="on");
		await p.waitForFunction(()=>navigator.serviceWorker.controller!==null,null,{timeout:10000});
		await open(2,thread);
		await click(".local_readlater_btn");
		const files = await p.evaluate(async()=> (await (await caches.open("redlibe-shell-3")).keys()).map(r=>new URL(r.url).pathname));
		assert(files.includes("/offline.html"));
		assert(!files.some(n=>n.includes("comments") || n.includes("settings") || n.includes("login")));
		await p.context().unrouteAll();
		await p.context().setOffline(true);
		await open(2,"/saved");
		assert.equal(await el("h1").innerText(),"Offline");
		assert.match(await el("#saved-list article").innerText(),/basil/);
		await p.context().setOffline(false);
		await open(2,"/settings");
		await el("#settings_search").fill("offline");
		await click("#clear_offline_cache_btn");
		await p.waitForFunction(()=>document.body.dataset.offline!=="on");
		assert.equal(await p.evaluate(async()=> (await caches.keys()).filter(k=>k.startsWith("redlibe-shell")).length),0);
		console.log("Theme filters, preference persistence, offline navigation, cache boundaries and opt-out passed");
		assert.deepEqual(errors,[]);
	} catch(e) {
		console.error("On",p?.url(),errors.slice(0,4));
		if(p) await shot("failed");
		throw e;
	} finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exit(1)});
