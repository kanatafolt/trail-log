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
with ThreadPoolExecutor(14) as ex:
 rows=list(ex.map(inspect,sites+['play.google.com/store/apps/details?id='+p+'&hl=ja&gl=JP' for p in packages]))
 for i in range(0,len(rows),5):print('::notice::'+' | '.join(rows[i:i+5]))
