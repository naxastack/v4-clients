#!/usr/bin/env python3
"""Disposable, loopback-only SDK account/funding acceptance. Never use real keys."""
from pathlib import Path
import json,os,subprocess,tempfile,socket,time,urllib.request,re,signal,sys
ROOT=Path('/home/peter/naxastack');SDK=ROOT/'v4-clients/v4-client-js';E=ROOT/'naxa-docs/develop/D20/tmp/D20-T06-20261123'
NODE='/home/peter/naxa-d8-validation-tools/node-v22.23.5-linux-x64/bin/node'
BIN='/home/peter/naxa-d20-t06/dydxprotocold'
BASE=Path('/home/peter/naxa-d20-t06');BASE.mkdir(mode=0o700,exist_ok=True)
work=Path(tempfile.mkdtemp(prefix='sdk-live-',dir=BASE));os.chmod(work,0o700)
home=work/'node';chain='naxa-business-'+str(time.time_ns());process=None

def call(*args):
 r=subprocess.run([BIN,*args],capture_output=True,text=True,timeout=90)
 if r.returncode: raise RuntimeError('Node command failed: '+args[0]+' '+r.stderr[-1500:])
 return r.stdout

def port():
 with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]
try:
 address=subprocess.check_output([NODE,'scripts/validate-business-live.cjs','--address'],cwd=SDK,text=True).strip()
 call('init','sdk-validator','--chain-id',chain,'--home',str(home))
 # The key creation response is deliberately not printed or retained in documents.
 call('keys','add','validator','--keyring-backend','test','--home',str(home),'--output','json')
 validator=call('keys','show','validator','-a','--keyring-backend','test','--home',str(home)).strip()
 genesis=home/'config/genesis.json';g=json.loads(genesis.read_text());denom0=g['app_state']['assets']['assets'][0]['denom']
 call('add-genesis-account',validator,'1000000000000000000000000stake,1000000000000000000000000adv4tnt','--home',str(home))
 call('add-genesis-account',address,'1000000000000000000000000adv4tnt,10000000'+denom0+',10000000adv-test','--home',str(home))
 call('gentx','validator','1000000000000000000stake','--chain-id',chain,'--keyring-backend','test','--home',str(home))
 call('collect-gentxs','--home',str(home))
 g=json.loads(genesis.read_text());state=g['app_state'];template=json.loads((ROOT/'v4-chain/protocol/testutil/constants/genesis.go').read_text().split('`')[1]);state['marketmap']=template['app_state']['marketmap']
 state['assets']['assets'].append({'id':1,'symbol':'ADV','denom':'adv-test','denom_exponent':-6,'has_market':False,'market_id':0,'atomic_resolution':-6})
 state['assets']['asset_policies']=[{'asset_id':i,'status':'ASSET_POLICY_STATUS_ACTIVE','deposits_enabled':True,'withdrawals_enabled':True,'spot_trading_enabled':True,'perpetual_enabled':i==0} for i in [0,1]]
 state['assets']['asset_policy_states']=[{'asset_id':i,'policy_version':'1','lifecycle_version':'1'} for i in [0,1]]
 state['clob']['clob_pairs'].append({'id':100,'spot_clob_metadata':{'base_asset_id':1,'quote_asset_id':0},'step_base_quantums':'1','subticks_per_tick':1,'quantum_conversion_exponent':0,'status':'STATUS_ACTIVE'})
 state['feetiers']['spot_fee_params']={'trading_fee_ppm':1000}
 genesis.write_text(json.dumps(g));rpc,grpc,p2p=port(),port(),port()
 config=home/'config/config.toml';config.write_text(re.sub(r'timeout_commit = "[^"\n]+"','timeout_commit = "500ms"',config.read_text()))
 log=open(work/'node.log','w');args=[BIN,'start','--home',str(home),'--grpc.address=127.0.0.1:'+str(grpc),'--rpc.laddr=tcp://127.0.0.1:'+str(rpc),'--p2p.laddr=tcp://127.0.0.1:'+str(p2p),'--p2p.seeds=','--p2p.persistent_peers=','--p2p.pex=false','--oracle.enabled=false','--slinky-vote-extension-oracle-enabled=false','--price-daemon-enabled=false','--liquidation-daemon-enabled=false','--bridge-daemon-enabled=false','--panic-on-daemon-failure-enabled=false','--unix-socket-address='+str(home/'daemon.sock'),'--minimum-gas-prices=0adv4tnt','--log_format=json']
 process=subprocess.Popen(args,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
 url='http://127.0.0.1:'+str(rpc)
 ready=False
 for i in range(120):
  if process.poll() is not None:break
  try:
   status=json.load(urllib.request.urlopen(url+'/status',timeout=2));ready=int(status['result']['sync_info']['latest_block_height'])>=2
   if ready:break
  except Exception:pass
  time.sleep(1)
 if not ready:raise RuntimeError('Isolated node did not become ready: '+(work/'node.log').read_text()[-2500:])
 cfg=work/'sdk.json';cfg.write_text(json.dumps({'rpc':url,'chain':chain,'denom0':denom0}))
 r=subprocess.run([NODE,'scripts/validate-business-live.cjs',str(cfg)],cwd=SDK,capture_output=True,text=True,timeout=240)
 (E/'25-sdk-live.log.txt').write_text('command=node scripts/validate-business-live.cjs <isolated-config>\n'+r.stdout+r.stderr+'\nexit='+str(r.returncode))
 print('SDK_LIVE exit='+str(r.returncode),r.stdout[-1200:],r.stderr[-1800:],flush=True)
 if r.returncode:raise RuntimeError('SDK live driver failed')
except Exception as ex:
 (E/'25-sdk-live-runner-error.txt').write_text(str(ex));print(str(ex)[-2000:],flush=True);sys.exit(1)
finally:
 if process and process.poll() is None:
  os.killpg(process.pid,signal.SIGTERM)
  try:process.wait(timeout=30)
  except subprocess.TimeoutExpired:os.killpg(process.pid,signal.SIGKILL);process.wait()
 # Private key material stays outside repositories; no unrelated path is deleted.
 (E/'25-sdk-live-state.json.txt').write_text(json.dumps({'work':str(work),'nodeStopped':process is None or process.poll() is not None,'isolatedChain':chain}))
