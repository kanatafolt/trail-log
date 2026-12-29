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
  print('::notice::',site, re.findall(r'<title[^>]*>(.*?)</title>',s,re.S)[0].strip()[:60].replace('\n',' '), *dict.fromkeys(urls))
 except Exception as e: print('::notice::',site,str(e))
with ThreadPoolExecutor(10) as ex:list(ex.map(inspect,sites+['play.google.com/store/apps/details?id='+p+'&hl=ja&gl=JP' for p in packages]))
