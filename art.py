from concurrent.futures import ThreadPoolExecutor
import json, urllib.request, urllib.parse, re, html
sites=['genshin.hoyoverse.com/ja/','hsr.hoyoverse.com/ja-jp/','zenless.hoyoverse.com/ja-jp/','endfield.gryphline.com/ja-jp','nte.perfectworld.com/jp/','azurpromilia.com/ja','www.azurpromilia.com/','silverpalace.global/','www.silverpalace.global/','silverpalace.jp/','nte.perfectworld.com/','azurpromilia.jp/']
packages=['com.miHoYo.GenshinImpact','com.HoYoverse.hkrpgoversea','com.HoYoverse.Nap','com.gryphline.endfield.gp','com.pwrd.nta','com.pwrd.nta.global','com.pwrd.nta.jp']
def inspect(site):
 try:
  url='https://'+site
  r=urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=12)
  s=r.read().decode(errors='ignore')
  tags=re.findall('<(?:link|meta) [^>]+>',s,re.I)
  urls=[]
  for tag in tags:
   if re.search('og:image|twitter:image|rel=["\x27](?:shortcut |apple-touch-)?icon',tag,re.I):
    m=re.search('(?:href|content)=["\x27]([^"\x27]+)',tag,re.I)
    if m:urls.append(urllib.parse.urljoin(r.url,html.unescape(m[1])))
  return str((site, re.findall(r'<title[^>]*>(.*?)</title>',s,re.S)[0].strip()[:60].replace('\n',' '), *dict.fromkeys(urls)))
 except Exception as e: return str((site,str(e)))
sites+=['silverpalace.elementagames.com/','silverpalace.elementagames.com/ja/','silverpalace.elementagames.com/ja-jp/','promilia.com/','www.promilia.com/','www.azurpromilia.jp/','azurpromilia.com/','genshin.hoyoverse.com/en/','genshin.hoyoverse.com/ja/home','hsr.hoyoverse.com/en-us/','endfield.gryphline.com/en-us','www.silverpalace.com/','silverpalace.com/']
def store(q):
 try:
  url='https://play.google.com/store/search?c=apps&hl=ja&gl=JP&q='+urllib.parse.quote(q)
  s=urllib.request.urlopen(url,timeout=10).read().decode()
  pkg=list(dict.fromkeys(re.findall(r'/store/apps/details\?id=([\w.]+)',s)))
  print('::notice::',q,pkg[:4],inspect('play.google.com/store/apps/details?id='+pkg[0]+'&hl=ja&gl=JP'))
 except Exception as e: print('::notice::',e)
with ThreadPoolExecutor() as ex:list(ex.map(store,['アズールプロミリア','白銀の城','NTE']))
