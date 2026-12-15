"""Install deterministic upstream replies only in the throwaway UI build."""
import json
import time


def install(root):
    url='/r/gardening/comments/plant1/winter_basil/'
    posts = []
    titles=['How do you keep basil alive through a cold winter?', 'Trying a grow light for the first time. Any tips?', 'What should I plant in a small sunny window?']
    for i in range(16):
        posts.append(dict(kind='t3',data=dict(id='plant'+str(i+1),name='t3_plant'+str(i+1),title=titles[i%3]+(' (part '+str(i+1)+')' if i>=3 else ''),subreddit='gardening',author='WindowGarden',is_self=True,domain='self.gardening',score=40+i,created_utc=int(time.time())-3000-i*300,num_comments=31,upvote_ratio=0.91,permalink=url.replace('plant1','plant'+str(i+1)),url='https://www.reddit.com'+url,selftext='Is a south-facing window **enough**?',selftext_html='<div class="md"><p>Is a south-facing window <strong>enough</strong>?</p></div>')))
    comments=[dict(kind='t1',data=dict(id='seed'+str(i+1),name='t1_seed'+str(i+1),parent_id='t3_plant1',score=7+i,author='SampleReader' if i==1 else 'Springtime',created_utc=int(time.time())-520-i*100,body='Mine prefers **morning light**',body_html='<div class="md"><p>Mine prefers <strong>morning light</strong>.</p></div>')) for i in range(3)]
    listing=lambda items:dict(kind='Listing',data=dict(children=items,after=None))
    fixtures={'thread':[listing(posts[:1]),listing(comments)],'listing':listing(posts),'about':{'data':{'display_name':'gardening','subscribers':14000,'title':'Gardening','public_description':'Growing plants in every season.','wiki_enabled':True}},'subs':listing([{'kind':'t5','data':{'display_name':'gardening'}}])}
    fixtures["first_saves"] = listing(posts[:1])
    fixtures["first_saves"]["data"]["after"] = "t3_plant1"
    fixtures["more_saves"] = listing(posts[1:3])
    fixtures["inbox"] = listing([
        dict(kind="t4",data=dict(id="mail1",name="t4_mail1",subject="Basil",author="Springtime",body="🌱"*120,new=True)),
        dict(kind="t1",data=dict(id="seed1",name="t1_seed1",subject="Replied",author="Springtime",body="Try watering it.",context=url,new=False))
    ])
    import copy
    locked = copy.deepcopy(fixtures["thread"])
    locked[0]["data"]["children"][0]["data"]["locked"] = True
    fixtures["locked"] = locked
    for tag,d in fixtures.items(): (root/(tag+'.json')).write_text(json.dumps(d))
    def addafter(filename, prefix, addition):
        path=root/filename
        data=path.read_text()
        start=data.index('\n',data.index(prefix))+1
        path.write_text(data[:start]+addition+'\n'+data[start:])
    addafter('client.rs', 'pub async fn json(path:', '''  {
        if path.contains("outage/") {return Err("Reddit rate limit exceeded".into());}
        let sample=if path.contains("/comments/locked") {include_str!("locked.json")} else if path.contains("/comments/"){include_str!("thread.json")} else if path.contains("about.json") {include_str!("about.json")} else if path.contains("subreddits/"){include_str!("subs.json")} else {include_str!("listing.json")};
        return Ok(serde_json::from_str(sample).unwrap());
      }''')
    addafter('client.rs', 'pub async fn authed_json(path:', '''  {
        if path.contains("v1/me") {return Ok((serde_json::json!({"name":"SampleReader","has_mail":true,"inbox_count":1}),None));}
        if path.contains("/saved.json") {
            let saved = if path.contains("after=t3_plant1") {include_str!("more_saves.json")} else {include_str!("first_saves.json")};
            return Ok((serde_json::from_str(saved).unwrap(),None));
        }
        if path.starts_with("/message/") {return Ok((serde_json::from_str(include_str!("inbox.json")).unwrap(),None));}
        return Ok((json(path,quarantine).await?,None))
      }''')
    addafter('client.rs', 'pub async fn authed_post(path:', '''  {
        let form: std::collections::HashMap<String,String> = url::form_urlencoded::parse(body_str.as_bytes()).into_owned().collect();
        let get = |key:&str| form.get(key).map(String::as_str).unwrap_or("");
        if path == "/api/submit" && get("sr") == "gardening" && get("title") == "Test submission" &&
              ((get("kind") == "link" && get("url") == "https://example.org/garden") ||
               (get("kind") == "self" && get("text") == "Test body")) {
            return Ok((serde_json::json!({"json":{"data":{"url":"https://www.reddit.com/r/gardening/comments/plant1/winter_basil/"}}}),None));
        }
        if (path == "/api/comment" && matches!(get("thing_id"), "t4_mail1"|"t1_seed1") && get("text") == "Thanks") ||
           (matches!(path.as_str(),"/api/vote"|"/api/save"|"/api/unsave"|"/api/del") && get("id") == "t1_seed2") ||
           (path == "/api/editusertext" && get("thing_id") == "t1_seed2" && get("text") == "Updated") ||
           (path == "/api/read_message" && get("id") == "t4_mail1") {
            return Ok((serde_json::json!({}),None));
        }
        return Err("The sample account is unavailable".to_string());
      }''')
    addafter('auth.rs','pub fn from_request(req:', '''  if std::env::var("SAMPLE_READER").is_ok() {
        return AuthContext::UserSession(SessionData{username: "SampleReader".into(), access_token:"".into(),refresh_token:"".into(),csrf_token:"local-test".into(),safety_controls:true,expires_at:0});
      }''')
