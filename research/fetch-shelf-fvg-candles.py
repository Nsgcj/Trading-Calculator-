import concurrent.futures,datetime,json,subprocess,urllib.parse
utc=datetime.timezone.utc
start=datetime.datetime(2025,3,30,tzinfo=utc)
end=datetime.datetime(2025,7,2,tzinfo=utc)
step=datetime.timedelta(days=10)
def get(start):
 query=urllib.parse.urlencode(dict(granularity=3600,start=start.strftime('%Y-%m-%dT%H:%M:%SZ'),end=min(start+step,end).strftime('%Y-%m-%dT%H:%M:%SZ')))
 url='https://api.exchange.coinbase.com/products/BTC-USD/candles?'+query
 raw=subprocess.check_output(['curl','-fsSL','--retry','2','--max-time','15',url])
 return json.loads(raw)
windows=[start+step*i for i in range(((end-start).days+9)//10)]
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
 rows=[r for group in pool.map(get,windows) for r in group]
open('coinbase-btcusd-hourly.json','w').write(json.dumps(rows))
