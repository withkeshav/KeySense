const fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process'),assert=require('assert');
const root=path.resolve(__dirname,'..');
assert.ok(fs.readFileSync(path.join(root,'src/main.js'),'utf8').includes('"Pick a chain above to see the address"'),'COPY_PLACEHOLDERS tracks the Seed to address empty text');
const {pathToFileURL}=require('url');
const http=require('http');
const chromeBin=process.env.CHROME_BIN || ['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(p=>fs.existsSync(p));
if(!chromeBin) throw Error('Chrome is required. Set CHROME_BIN to its executable path.');
// Serve the packaged site, not the development checkout, for hosted-page checks.
const release=fs.mkdtempSync(path.join(os.tmpdir(),'keysense-public-'));
const packaged=path.join(release,'site');
const hostedPackaged=path.join(release,'hosted-site');
require('child_process').execFileSync(process.execPath,[path.join(root,'tools/package-site.js'),packaged]);
require('child_process').execFileSync(process.execPath,[path.join(root,'tools/package-site.js'),hostedPackaged,'--hosted']);
const server=http.createServer((req,res)=>{
 let name=new URL(req.url,'http://localhost').pathname;
 let base=packaged;
 if(name.startsWith('/hosted/')){base=hostedPackaged;name=name.slice('/hosted'.length);}
 const file=path.join(base,name==='/'?'index.html':name);
 if(!file.startsWith(base+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
 const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
 res.setHeader('Content-Type',mime[path.extname(file)]||'text/plain');
 fs.createReadStream(file).pipe(res);
});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'keysense-chrome-'));
 const chrome=spawn(chromeBin,['--headless=new','--no-sandbox','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
 // Keep startup errors instead of hiding the reason Chrome failed to launch.
 let startupLog='',launchError;
 chrome.stderr.on('data',chunk=>{startupLog=(startupLog+chunk.toString()).slice(-8000);});
 chrome.on('error',error=>{launchError=error;});
 const stopped=new Promise(resolve=>{chrome.once('exit',resolve);chrome.once('error',resolve);});
 try{
  const portFile=path.join(profile,'DevToolsActivePort');
  const deadline=Date.now()+30000;
  while(!fs.existsSync(portFile)&&!launchError&&chrome.exitCode===null&&chrome.signalCode===null&&Date.now()<deadline)await pause(100);
  if(!fs.existsSync(portFile))throw Error('Chrome did not become ready: '+(launchError?.message || ('exit='+chrome.exitCode+', signal='+chrome.signalCode))+'\n'+startupLog);
  const port=fs.readFileSync(portFile,'utf8').split('\n')[0];
  for(const mode of ['healthy','zero','throws','missing','second-zero','hosted-healthy','no-subtle']){
   const healthy=mode==='healthy'||mode==='hosted-healthy'||mode==='no-subtle';
   const target=await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();
   const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
   let seq=0;const pending=new Map(),errors=[];
   ws.onmessage=ev=>{const d=JSON.parse(ev.data);if(d.id){const p=pending.get(d.id);pending.delete(d.id);d.error?p.reject(d.error):p.resolve(d.result);}else if(d.method==='Runtime.exceptionThrown')errors.push(d.params.exceptionDetails.text);};
   const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;const timeout=setTimeout(()=>{pending.delete(id);reject(Error('Browser command timed out: '+method));},20000);pending.set(id,{resolve:v=>{clearTimeout(timeout);resolve(v);},reject:e=>{clearTimeout(timeout);reject(e);}});ws.send(JSON.stringify({id,method,params}));});
   const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
   await send('Page.enable');await send('Runtime.enable');
   const stubs={zero:'b=>{b.fill(0);return b}',throws:'()=>{throw Error("test source failed")}',missing:'undefined','second-zero':'b=>{for(let i=0;i<b.length;i++)b[i]=window.__draw?0:i;window.__draw=1;return b}'};
   await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__ksCounts={fromMnemonic:0,seed:0};window.__cspViolations=[];document.addEventListener('securitypolicyviolation',e=>window.__cspViolations.push(e.violatedDirective+' '+e.blockedURI));window.__ksHookError=null;(function(){var real;Object.defineProperty(window,'ethers',{configurable:true,get:function(){return real;},set:function(v){real=v;try{var f=v.utils.HDNode.fromMnemonic;v.utils.HDNode.fromMnemonic=function(){window.__ksCounts.fromMnemonic++;return f.apply(this,arguments);};var sd=v.utils.mnemonicToSeed;Object.defineProperty(v.utils,'mnemonicToSeed',{configurable:true,value:function(){window.__ksCounts.seed++;return sd.apply(this,arguments);}});}catch(e){window.__ksHookError=String(e);}}});})();`});
   if(mode==='no-subtle')await send('Page.addScriptToEvaluateOnNewDocument',{source:`Object.defineProperty(crypto,'subtle',{value:undefined,configurable:true});`});
   if(!healthy)await send('Page.addScriptToEvaluateOnNewDocument',{source:`Object.defineProperty(crypto,'getRandomValues',{value:${stubs[mode]},configurable:true});`});
   const url=mode==='hosted-healthy'?'http://127.0.0.1:'+server.address().port+'/hosted/index.html':pathToFileURL(path.join(root,'index.html')).href;await send('Page.navigate',{url});
   for(let i=0;i<100;i++){if(await evaluate(`location.href===${JSON.stringify(url)} && document.readyState==='complete'`))break;await pause(100);}
   if(healthy){
    const boot=await evaluate(`({counts:Object.assign({},window.__ksCounts),hookError:window.__ksHookError,learnStep2:document.getElementById('learnStep2Live').textContent,learnGrid:document.getElementById('learnChainGrid').textContent,csp:window.__cspViolations.slice()})`);
    assert.equal(boot.hookError,null,mode+' ethers counter hook');
    assert.equal(boot.counts.fromMnemonic,0,mode+' load-time fromMnemonic');
    assert.equal(boot.counts.seed,0,mode+' load-time mnemonicToSeed');
    assert.equal(boot.learnStep2.trim(),'',mode+' Learn must not render at load');
    assert.equal(boot.learnGrid.trim(),'',mode+' Learn grid must not render at load');
    assert.deepEqual(boot.csp,[],mode+' CSP violations at load');
    if(mode==='no-subtle')assert.equal(await evaluate(`window.isSecureContext===true && crypto.subtle===undefined`),true,'no-subtle override took effect');
    const ui=await evaluate(`({
      label: document.querySelector('.seed-bar-label').textContent.trim(),
      placeholder: document.getElementById('seedBarValue').textContent,
      prompts: Array.from(document.querySelectorAll('p.quiz-item strong')).filter(x=>x.textContent.startsWith('Predict first')).length,
      emptyDetails: Array.from(document.querySelectorAll('details')).filter(d=>d.children.length===1&&d.firstElementChild.tagName==='SUMMARY').length,
      needsHttps: /needs\s+https/i.test(document.body.textContent),
      staleRng: /instead of the browser's RNG|hash becomes your seed|does not depend on this machine|becomes the entropy/i.test(document.body.textContent),
      entropyCopy: document.getElementById('entropyBody').textContent + ' ' + document.getElementById('entropyHeader').textContent
    })`);
    assert.equal(ui.label,'Your practice seed',mode+' sticky bar label');
    assert.equal(ui.placeholder,'No practice seed yet - click Generate on Seed to address',mode+' sticky bar placeholder');
    assert.equal(ui.prompts,6,mode+' Predict first prompt count');
    assert.equal(ui.emptyDetails,0,mode+' empty details count');
    assert.equal(ui.needsHttps,false,mode+' no false Needs HTTPS copy');
    assert.equal(ui.staleRng,false,mode+' no stale replace-RNG copy');
    assert(ui.entropyCopy.includes('Reproducible mode') && ui.entropyCopy.includes('browser randomness') && ui.entropyCopy.includes('without HTTPS'),mode+' entropy copy names mixed default, Reproducible mode and offline use');
   }
   const result=await evaluate(`(()=>{document.getElementById('genMnemonic').click();return {valid:ethers.utils.isValidMnemonic(document.getElementById('mnemonic').value),error:document.getElementById('error').textContent,warning:document.getElementById('entropyCanaryWarning').textContent,counts:Object.assign({},window.__ksCounts)}})()`);
   assert.equal(result.valid,healthy,mode+' generate');
   if(healthy){assert.equal(result.counts.fromMnemonic,0,mode+' Generate fromMnemonic');assert.equal(result.counts.seed,0,mode+' Generate mnemonicToSeed');}
   if(!healthy){assert.match(result.error,/blocked/);assert.match(result.warning,/blocked/);}
   await evaluate(`document.getElementById('vanityPattern').value='0xa';document.getElementById('vanityStart').click()`);
   for(let i=0;i<50;i++){if(await evaluate(`document.getElementById('vanityResult').style.display==='block' || document.getElementById('vanityError').textContent.length>0`))break;await pause(100);}
   const vanity=await evaluate(`({visible:document.getElementById('vanityResult').style.display==='block',error:document.getElementById('vanityError').textContent,startDisabled:document.getElementById('vanityStart').disabled})`);
   assert.equal(vanity.visible,healthy,mode+' vanity');if(!healthy){assert.match(vanity.error,/blocked/);assert.equal(vanity.startDisabled,false);}
   const entropy=await evaluate(`(()=>{let dice=document.getElementById('diceInput');dice.value='123456'.repeat(9);dice.dispatchEvent(new Event('input'));document.getElementById('entropyGenBtn').click();return document.getElementById('entropyError').textContent})()`);
   if(!healthy)assert.match(entropy,/blocked|no crypto/);else assert.equal(entropy,'');
   if(!healthy){
    const replay=await evaluate(`(()=>{document.getElementById('entropyReproducible').checked=true;document.getElementById('entropyGenBtn').click();return {error:document.getElementById('entropyError').textContent,valid:ethers.utils.isValidMnemonic(document.getElementById('mnemonic').value)}})()`);
    assert.equal(replay.error,'');assert.equal(replay.valid,true);
   }
   assert.deepEqual(errors,[],mode+' uncaught errors');
   if(healthy){
    const brain=await evaluate(`(async()=>{
      const pass=document.getElementById('brainPass');
      pass.value='correct horse battery staple';
      pass.dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('brainCompute').click();
      const wait=async()=>{for(let i=0;i<200;i++){const s=document.getElementById('brainSol').textContent;const e=document.getElementById('brainError').textContent;if(e||document.getElementById('brainAddress').textContent!=='—'&&s!=='Loading…'&&s!=='Deriving…'&&s!=='—')break;await new Promise(r=>setTimeout(r,25));}};
      await wait();
      return {eth:document.getElementById('brainAddress').textContent,sol:document.getElementById('brainSol').textContent,error:document.getElementById('brainError').textContent};
    })()`);
    assert.equal(brain.error,'',mode+' brain wallet error with subtle='+mode);
    assert.equal(brain.eth,'0xbc5f7b96F113AA74fe3B6AC9Cb3B447b138fb5Fc',mode+' brain wallet ETH fixture');
    assert.equal(brain.sol,'7TmmmtKYDuY5pkTveBDamDzRRkNtmUHpGPthsXQjpuE2',mode+' brain wallet Solana fixture');
    const phrase='abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
    const addresses=await evaluate(`(async()=>{
      const phrase=${JSON.stringify(phrase)};
      const root=ethers.utils.HDNode.fromMnemonic(phrase);
      const ethPath="m/44'/60'/0'/0/0";
      const btcPath="m/84'/0'/0'/0/0";
      return {eth:(await formatAddress(phrase,ethPath,44,60,root.derivePath(ethPath).privateKey,'')).address,
       btc:(await formatAddress(phrase,btcPath,84,0,root.derivePath(btcPath).privateKey,'')).address};
    })()`);
    assert.equal(addresses.eth,'0x9858EfFD232B4033E47d90003D41EC34EcaEda94');
    assert.equal(addresses.btc,'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu');
    await evaluate(`(()=>{clearDerivationContext();window.__ksCounts.fromMnemonic=0;window.__ksCounts.seed=0;document.querySelector('[data-preset="eth"]').click();})()`);
    for(let i=0;i<100;i++){if(await evaluate(`document.getElementById('success').style.display==='block' && document.getElementById('loading').style.display==='none'`))break;await pause(30);}
    const deriveCounts=await evaluate(`Object.assign({},window.__ksCounts)`);
    assert.equal(deriveCounts.fromMnemonic,0,'Derive must not call HDNode.fromMnemonic');
    assert.equal(deriveCounts.seed,1,'Derive should expand the seed once');
    assert.equal(await evaluate(`document.getElementById('address').textContent.startsWith('0x')`),true,'EVM derive after Generate');
    assert.equal(await evaluate(`document.getElementById('copyAddressBtn').disabled`),false,mode+' copy enabled after fresh derive');
    assert.equal(await evaluate(`document.getElementById('printWalletBtn').disabled`),false,mode+' print enabled after fresh derive');
    await evaluate(`(()=>{const idx=document.getElementById('index');idx.value='1';idx.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    const stale=await evaluate(`({addr:document.getElementById('address').textContent,copy:document.getElementById('copyAddressBtn').disabled,print:document.getElementById('printWalletBtn').disabled,addressLabel:document.getElementById('addressLabel').textContent,pkLabel:document.getElementById('privateKeyLabel').textContent,pubLabel:document.getElementById('pubKeyLabel').textContent,loading:document.getElementById('loading').style.display})`);
    assert.equal(stale.addr,'—',mode+' input edit clears address');
    assert.equal(stale.copy,true,mode+' input edit disables copy');
    assert.equal(stale.print,true,mode+' input edit disables print');
    assert.equal(stale.addressLabel,'Address',mode+' address label reset');
    assert.equal(stale.pkLabel,'Private key',mode+' private label reset');
    assert.equal(stale.pubLabel,'Public key',mode+' public label reset');
    assert.equal(stale.loading,'none',mode+' loading cleared on edit');
    await evaluate(`document.getElementById('derive').click()`);
    for(let i=0;i<100;i++){if(await evaluate(`document.getElementById('success').style.display==='block' && document.getElementById('loading').style.display==='none'`))break;await pause(30);}
    const copyFail=await evaluate(`(()=>{Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true});document.getElementById('copyAddressBtn').click();const toast=document.getElementById('toast').textContent;delete navigator.clipboard;return toast;})()`);
    assert.match(copyFail,/Copy failed/,mode+' clipboard absence shows failure toast');
    await evaluate(`(()=>{window.__savedQr2=QRCode.toCanvas;window.__pendingQr=null;QRCode.toCanvas=function(c,t,o,cb){window.__pendingQr=cb;};document.getElementById('index').value='2';document.getElementById('derive').click();})()`);
    for(let i=0;i<100;i++){if(await evaluate(`document.getElementById('address').textContent.startsWith('0x') && window.__pendingQr!==null`))break;await pause(10);}
    assert.equal(await evaluate(`typeof window.__pendingQr`),'function',mode+' delayed QR callback captured');
    await evaluate(`(()=>{const idx=document.getElementById('index');idx.value='3';idx.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await evaluate(`window.__pendingQr(null)`);
    await pause(50);
    const race=await evaluate(`({addr:document.getElementById('address').textContent,copy:document.getElementById('copyAddressBtn').disabled,print:document.getElementById('printWalletBtn').disabled,loading:document.getElementById('loading').style.display,success:document.getElementById('success').style.display,qr:!!document.querySelector('#qrHost canvas')})`);
    assert.equal(race.addr,'—',mode+' stale async derive must not restore address');
    assert.equal(race.copy,true,mode+' stale async derive keeps copy disabled');
    assert.equal(race.print,true,mode+' stale async derive keeps print disabled');
    assert.equal(race.loading,'none',mode+' stale async derive keeps loading hidden');
    assert.equal(race.success,'none',mode+' stale async derive keeps success hidden');
    assert.equal(race.qr,false,mode+' stale async QR is cleared');
    await evaluate(`QRCode.toCanvas=window.__savedQr2;window.__pendingQr=null;document.getElementById('derive').click()`);
    for(let i=0;i<100;i++){if(await evaluate(`document.getElementById('success').style.display==='block' && document.getElementById('address').textContent.startsWith('0x')`))break;await pause(30);}
    assert.equal(await evaluate(`document.getElementById('copyAddressBtn').disabled`),false,mode+' fresh derive re-enables copy');
    await evaluate(`(()=>{window.__ksCounts.fromMnemonic=0;window.__ksCounts.seed=0;document.querySelector('[data-preset="solana"]').click();})()`);
    for(let i=0;i<100;i++){if(await evaluate(`document.getElementById('success').style.display==='block' && document.getElementById('loading').style.display==='none' && !document.getElementById('address').textContent.startsWith('0x') && document.getElementById('address').textContent!=='—'`))break;await pause(30);}
    const solCounts=await evaluate(`Object.assign({},window.__ksCounts)`);
    assert.equal(solCounts.fromMnemonic,0,'Solana Derive fromMnemonic');
    assert.equal(solCounts.seed,0,'Solana Derive must reuse the cached seed without another mnemonicToSeed');
    await evaluate(`document.querySelector('[data-preset="eth"]').click()`);
    for(let i=0;i<100;i++){if(await evaluate(`document.getElementById('address').textContent.startsWith('0x')`))break;await pause(30);}
    await evaluate(`(()=>{const dev=document.getElementById('devModeToggle');dev.checked=true;dev.dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('treeBuildBtn').click();document.getElementById('devBatchFrom').value='0';document.getElementById('devBatchTo').value='1';document.getElementById('devBatchBtn').click();})()`);
    for(let i=0;i<100;i++){if(await evaluate(`document.querySelectorAll('#devBatchTbody tr').length>0`))break;await pause(30);}
    assert.equal(await evaluate(`document.querySelectorAll('#devBatchTbody tr').length>0`),true,mode+' dev batch renders');
    assert.equal(await evaluate(`!document.getElementById('treeContainer').textContent.includes('No tree yet')`),true,mode+' tree renders');
    await evaluate(`(()=>{const mn=document.getElementById('mnemonic');mn.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    const clearedPanels=await evaluate(`({tree:document.getElementById('treeContainer').textContent.includes('No tree yet'),rows:document.querySelectorAll('#devBatchTbody tr').length,wrap:document.getElementById('devBatchTableWrap').style.display,addr:document.getElementById('address').textContent})`);
    assert.equal(clearedPanels.tree,true,mode+' seed edit clears tree');
    assert.equal(clearedPanels.rows,0,mode+' seed edit clears dev batch rows');
    assert.equal(clearedPanels.wrap,'none',mode+' seed edit hides dev batch wrap');
    assert.equal(clearedPanels.addr,'—',mode+' seed edit clears Home result');
    await evaluate(`(()=>{const dev=document.getElementById('devModeToggle');if(dev.checked){dev.checked=false;dev.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
    await evaluate(`document.getElementById('mnemonicWordCount').value='24';document.getElementById('genMnemonic').click()`);
    assert.equal(await evaluate(`document.getElementById('mnemonic').value.trim().split(/\\s+/).length`),24);
    await evaluate(`document.getElementById('seedBarClear').click()`);
    assert.equal(await evaluate(`document.getElementById('mnemonic').value`),'');
    // Exercise the actual print button using public fixtures; never open a system printer.
    if(mode==='healthy') {
     await evaluate(`window.__printCalls=0;window.print=()=>{window.__printCalls++};document.getElementById('printWalletBtn').click()`);
     assert.equal(await evaluate(`window.__printCalls`),0,'print refuses missing derivation');
     for(const words of [12,15,18,21,24]) {
      await evaluate(`document.getElementById('mnemonic').value=ethers.utils.entropyToMnemonic('0x'+'00'.repeat(${words}/3*4));document.getElementById('bip39Pass').value='TREZOR';document.getElementById('derive').click()`);
      for(let i=0;i<100;i++){if(await evaluate(`document.getElementById('success').style.display==='block'`))break;await pause(30);}
      await evaluate(`document.getElementById('printWalletBtn').click()`);
      for(let i=0;i<100;i++){if(await evaluate(`document.body.classList.contains('print-active')`))break;await pause(30);}
      const printed=await evaluate(`({words:[...document.querySelectorAll('#pwWordGrid .pw-word')].map(n=>n.textContent).filter(Boolean),address:document.getElementById('pwAddress').textContent,shown:document.getElementById('address').textContent,path:document.getElementById('pwPath').textContent,note:document.getElementById('pwPassphrase').textContent,qr:!!document.querySelector('#pwQrHost canvas')})`);
      assert.equal(printed.words.length,words);assert.equal(printed.address,printed.shown);assert.equal(printed.path,"m/44'/60'/0'/0/0");assert.match(printed.note,/Required/);assert(!printed.note.includes('TREZOR'));assert(printed.qr);
      await pause(650);assert(await evaluate(`document.body.classList.contains('print-active')`),'print content must survive a slow dialog');
      if(words===24){const pdf=await send('Page.printToPDF',{preferCSSPageSize:true,printBackground:true});fs.writeFileSync(path.join(os.tmpdir(),'keysense-print-audit.pdf'),Buffer.from(pdf.data,'base64'));}
      await evaluate(`window.dispatchEvent(new Event('afterprint'))`);
      assert.equal(await evaluate(`document.getElementById('pwPrivateKey').textContent`),'');assert.equal(await evaluate(`document.querySelectorAll('#pwWordGrid .pw-word').length`),0);
     }
     const calls=await evaluate(`window.__printCalls`);
     await evaluate(`(()=>{const idx=document.getElementById('index');idx.value='8';idx.dispatchEvent(new Event('input',{bubbles:true}));})()`);
     assert.equal(await evaluate(`document.getElementById('printWalletBtn').disabled`),true,'stale path disables print');
     await evaluate(`document.getElementById('printWalletBtn').click()`);
     assert.equal(await evaluate(`window.__printCalls`),calls,'stale path must not print');
     await evaluate(`(()=>{const idx=document.getElementById('index');idx.value='0';idx.dispatchEvent(new Event('input',{bubbles:true}));const p=document.getElementById('bip39Pass');p.value='changed';p.dispatchEvent(new Event('input',{bubbles:true}));})()`);
     assert.equal(await evaluate(`document.getElementById('printWalletBtn').disabled`),true,'stale passphrase disables print');
     await evaluate(`document.getElementById('printWalletBtn').click()`);
     assert.equal(await evaluate(`window.__printCalls`),calls,'stale passphrase must not print');
     await evaluate(`(()=>{const p=document.getElementById('bip39Pass');p.value='';p.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('seedBarClear').click();})()`);
     await evaluate(`(()=>{const mn=document.getElementById('mnemonic');mn.value=${JSON.stringify(phrase)};mn.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-preset="btc-native"]').click();document.getElementById('derive').click();})()`);
     for(let i=0;i<100;i++){if(await evaluate(`document.getElementById('success').style.display==='block'`))break;await pause(30);}
     await evaluate(`document.getElementById('printWalletBtn').click()`);
     for(let i=0;i<100;i++){if(await evaluate(`document.body.classList.contains('print-active')`))break;await pause(30);}
     assert.equal(await evaluate(`document.getElementById('pwAddress').textContent`),'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu');
     assert.equal(await evaluate(`document.getElementById('pwWif').textContent===document.getElementById('wifOut').textContent`),true);
     assert.match(await evaluate(`document.getElementById('pwPassphrase').textContent`),/No extra/);
     await evaluate(`window.dispatchEvent(new Event('afterprint'));window.__savedQr=QRCode.toCanvas;QRCode.toCanvas=(c,t,o,cb)=>cb(new Error('test QR failure'));document.getElementById('printWalletBtn').click()`);
     await pause(100);
     assert.equal(await evaluate(`document.body.classList.contains('print-active')`),false,'QR failure stops printing');
     assert.equal(await evaluate(`document.getElementById('pwPrivateKey').textContent`),'','QR failure clears secrets');
     await evaluate(`QRCode.toCanvas=window.__savedQr;document.getElementById('seedBarClear').click()`);
     console.log('PASS print: all five word counts, matching fields, passphrase note, QR, stale-input guard, slow-dialog retention and cleanup');
    }

   }
   if(healthy){
    await evaluate(`(()=>{window.__ksCounts.fromMnemonic=0;window.__ksCounts.seed=0;window.__cspViolations=[];document.querySelector('[data-tab="learn"]').click();})()`);
    for(let i=0;i<100;i++){if(await evaluate(`document.getElementById('learnChainGrid').textContent.trim().length>0 && document.getElementById('learnStep2Live').textContent.trim().length>0`))break;await pause(30);}
    const learnBoot=await evaluate(`({counts:Object.assign({},window.__ksCounts),step2:document.getElementById('learnStep2Live').textContent,grid:document.getElementById('learnChainGrid').textContent,csp:window.__cspViolations.slice()})`);
    assert.equal(learnBoot.counts.fromMnemonic,0,mode+' Learn open fromMnemonic');
    assert.equal(learnBoot.counts.seed,1,mode+' Learn open should expand fallback seed once');
    assert(learnBoot.step2.length>0 && learnBoot.grid.length>0,'Learn widgets render on open');
    assert.deepEqual(learnBoot.csp,[],mode+' CSP violations after Learn open');
    const state=await evaluate(`(async()=>{
      const host=document.getElementById('recoveryDetective');
      const before=document.getElementById('mnemonic').value;
      const saved=JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]);
      const byId=id=>document.getElementById('rd-'+id);
      const choose=(name,value)=>host.querySelector('input[name="rd-'+name+'"][value="'+value+'"]').click();
      const outcomes=[];
      const phrase='abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
      const root=ethers.utils.HDNode.fromMnemonic(phrase);
      for(const [name,purpose] of [['legacy',44],['native',84],['taproot',86]]){
        choose('format',name);
        const path=byId('path').textContent;
        const actual=await formatAddress(phrase,path,purpose,0,root.derivePath(path).privateKey,'');
        outcomes.push(byId('address').textContent===actual.address);
      }
      byId('reset').click();byId('compare').click();
      outcomes.push(byId('match').textContent.startsWith('Not a match') && byId('explain').hidden);
      choose('format','native');byId('compare').click();byId('check').click();
      outcomes.push(byId('feedback').textContent.startsWith('Choose'));
      choose('reason','network');byId('check').click();outcomes.push(byId('complete').hidden);
      choose('reason','route');byId('check').click();
      outcomes.push(!byId('complete').hidden && byId('completionNote').textContent.includes('with help'));
      choose('format','legacy');outcomes.push(byId('complete').hidden);
      byId('reset').click();byId('hint').click();choose('format','native');byId('compare').click();choose('reason','route');byId('check').click();
      outcomes.push(byId('completionNote').textContent.includes('with help'));
      byId('reset').click();choose('format','native');byId('compare').click();choose('reason','route');byId('check').click();
      outcomes.push(!byId('complete').hidden && byId('completionNote').textContent.includes('explained'));
      byId('reset').click();
      outcomes.push(byId('complete').hidden && byId('hintText').hidden);
      outcomes.push(before===document.getElementById('mnemonic').value);
      outcomes.push(saved===JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]));
      return outcomes;
    })()`);
    assert(state.every(Boolean),'Recovery Detective fixtures, feedback, reset and isolation: '+JSON.stringify(state));
    console.log('PASS Recovery Detective in '+mode+' with unchanged seed and no saved progress');
    // S1: 24-word phrase plus passphrase must show the words-only key in the words scope.
    await evaluate(`(()=>{document.querySelector('[data-tab="derive"]').click();const phrase=ethers.utils.entropyToMnemonic('0x'+'00'.repeat(32));const mn=document.getElementById('mnemonic');mn.value=phrase;mn.dispatchEvent(new Event('input',{bubbles:true}));const p=document.getElementById('bip39Pass');p.value='TREZOR';p.dispatchEvent(new Event('input',{bubbles:true}));clearDerivationContext();window.__ksCounts.fromMnemonic=0;window.__ksCounts.seed=0;document.querySelector('[data-tab="learn"]').click();})()`);
    for(let i=0;i<100;i++){if(await evaluate(`document.getElementById('learnChainGrid').textContent.trim().length>0 && document.getElementById('learnStep2Live').textContent.trim().length>0`))break;await pause(30);}
    const s1=await evaluate(`(()=>{
      const initialCounts=Object.assign({},window.__ksCounts);
      const phrase=ethers.utils.entropyToMnemonic('0x'+'00'.repeat(32));
      document.querySelector('[data-scope="words"]').click();
      const wordsText=document.getElementById('accessScopeHost').textContent;
      const wordsVal=document.querySelector('#accessScopeHost .output-value').textContent;
      document.querySelector('[data-scope="words-pass"]').click();
      const passText=document.getElementById('accessScopeHost').textContent;
      return {phrase:phrase,wordsText:wordsText,wordsVal:wordsVal,passText:passText,
        expectWords:ethers.utils.HDNode.fromMnemonic(phrase,'').privateKey,
        expectPass:ethers.utils.HDNode.fromMnemonic(phrase,'TREZOR').privateKey,
        counts:initialCounts};
    })()`);
    assert.equal(s1.counts.seed,2,mode+' Learn open with passphrase uses 2 expansions');
    assert.equal(s1.counts.fromMnemonic,0,mode+' Learn open with passphrase fromMnemonic');
    assert(s1.wordsText.includes('24 words') && !s1.wordsText.includes('12 words'),mode+' words scope uses actual word count');
    assert.equal(s1.wordsVal,s1.expectWords,mode+' words scope shows words-only private key');
    assert.notEqual(s1.wordsVal,s1.expectPass,mode+' words scope excludes passphrase');
    assert(!/unfunded/i.test(s1.passText),mode+' words-pass copy has no unfunded');
    await evaluate(`(()=>{document.querySelector('[data-tab="derive"]').click();const p=document.getElementById('bip39Pass');p.value='';p.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    console.log('PASS S1 words-only panel in '+mode);
   }
   if(mode==='healthy'){
    // Every offered BIP39 language: Generate, then Derive, matches an independent ethers root.
    const langs=['en','cz','es','fr','it','ja','ko','zh','zh_tw'];
    for(const lang of langs){
     const res=await evaluate(`(async()=>{
       document.querySelector('[data-tab="derive"]').click();
       document.getElementById('seedBarClear').click();
       document.querySelector('[data-preset="eth"]').click();
       const sel=document.getElementById('mnemonicLang');
       sel.value=${JSON.stringify(lang)};sel.dispatchEvent(new Event('change',{bubbles:true}));
       document.getElementById('mnemonicWordCount').value='12';
       document.getElementById('genMnemonic').click();
       const phrase=document.getElementById('mnemonic').value.trim();
       const wl=ethers.wordlists[${JSON.stringify(lang)}];
       const valid=ethers.utils.isValidMnemonic(phrase,wl);
       const root=ethers.utils.HDNode.fromMnemonic(phrase,'',wl);
       const expected=new ethers.Wallet(root.derivePath("m/44'/60'/0'/0/0").privateKey).address;
       document.getElementById('derive').click();
       for(let i=0;i<120;i++){if(document.getElementById('success').style.display==='block'&&document.getElementById('loading').style.display==='none')break;await new Promise(r=>setTimeout(r,30));}
       return {phrase:phrase,valid:valid,expected:expected,address:document.getElementById('address').textContent,error:document.getElementById('error').textContent,lang:sel.value};
     })()`);
     assert.equal(res.valid,true,lang+' generated phrase valid in its wordlist');
     assert.equal(res.error,'',lang+' derive error');
     assert.equal(res.address,res.expected,lang+' derived EVM address');
     assert.equal(res.lang,lang,lang+' selector stays on language');
    }
    // A pasted non-English phrase is detected even when the selector is left on English.
    const detect=await evaluate(`(async()=>{
      const ent=new Uint8Array(16);for(let i=0;i<16;i++)ent[i]=i;
      const esPhrase=ethers.utils.entropyToMnemonic(ent,ethers.wordlists.es);
      document.getElementById('seedBarClear').click();
      document.querySelector('[data-preset="eth"]').click();
      const sel=document.getElementById('mnemonicLang');sel.value='en';sel.dispatchEvent(new Event('change',{bubbles:true}));
      const mn=document.getElementById('mnemonic');mn.value=esPhrase;mn.dispatchEvent(new Event('input',{bubbles:true}));
      sel.value='en';
      document.getElementById('derive').click();
      for(let i=0;i<120;i++){if(document.getElementById('success').style.display==='block'&&document.getElementById('loading').style.display==='none')break;await new Promise(r=>setTimeout(r,30));}
      return {lang:sel.value,address:document.getElementById('address').textContent,error:document.getElementById('error').textContent};
    })()`);
    assert.equal(detect.lang,'es','pasted Spanish phrase switches language selector');
    assert.equal(detect.address,'0xcEaF9C931B0cbc08262b4472BF06285784217E27','pasted Spanish phrase derives expected EVM address');
    assert.equal(detect.error,'','pasted Spanish phrase has no error');
    console.log('PASS all 9 BIP39 languages generate and derive, plus auto-detection');

    // Entropy lab: Simulate 50 rolls reaches the 12-word gate; saved-salt replay reproduces the phrase.
    const entropyLab=await evaluate(`(async()=>{
      document.querySelector('[data-tab="derive"]').click();
      document.getElementById('seedBarClear').click();
      const langSel=document.getElementById('mnemonicLang');langSel.value='en';langSel.dispatchEvent(new Event('change',{bubbles:true}));
      const expert=document.getElementById('expertModeToggle');expert.checked=true;expert.dispatchEvent(new Event('change',{bubbles:true}));
      document.getElementById('clearEntropyBtn').click();
      document.getElementById('entropyReproducible').checked=false;
      document.getElementById('entropyLowOverride').checked=false;
      document.getElementById('rollManyBtn').click();
      for(let i=0;i<200;i++){if(document.getElementById('diceInput').value.length>=50)break;await new Promise(r=>setTimeout(r,30));}
      const diceLen=document.getElementById('diceInput').value.length;
      const prog=document.getElementById('entropyProgress').textContent;
      const gateDisabled=document.getElementById('entropyGenBtn').disabled;
      document.getElementById('entropyGenBtn').click();
      await new Promise(r=>setTimeout(r,120));
      const phrase1=document.getElementById('mnemonic').value.trim();
      const prov1=document.getElementById('entropyProvenance').textContent;
      const salt=(prov1.match(/0x[0-9a-f]{64}/)||[])[0]||'';
      const err1=document.getElementById('entropyError').textContent;
      document.getElementById('entropySavedSalt').value=salt;
      document.getElementById('entropyGenBtn').click();
      await new Promise(r=>setTimeout(r,120));
      const phrase2=document.getElementById('mnemonic').value.trim();
      const prov2=document.getElementById('entropyProvenance').textContent;
      const salt2=(prov2.match(/0x[0-9a-f]{64}/)||[])[0]||'';
      document.getElementById('entropySavedSalt').value='01'.repeat(32);
      document.getElementById('entropyGenBtn').click();
      await new Promise(r=>setTimeout(r,120));
      const phrase3=document.getElementById('mnemonic').value.trim();
      document.getElementById('entropySavedSalt').value='not-a-salt';
      document.getElementById('entropyGenBtn').click();
      await new Promise(r=>setTimeout(r,120));
      const badErr=document.getElementById('entropyError').textContent;
      document.getElementById('entropySavedSalt').value='';
      document.getElementById('clearEntropyBtn').click();
      expert.checked=false;expert.dispatchEvent(new Event('change',{bubbles:true}));
      return {diceLen:diceLen,prog:prog,gateDisabled:gateDisabled,phrase1:phrase1,phrase2:phrase2,phrase3:phrase3,salt:salt,salt2:salt2,err1:err1,badErr:badErr};
    })()`);
    assert.equal(entropyLab.diceLen,50,'Simulate 50 produces 50 dice rolls');
    assert.match(entropyLab.prog,/129 \/ 128/,'50 rolls reach the 128-bit gate');
    assert.equal(entropyLab.gateDisabled,false,'Generate enabled at 129 bits');
    assert.equal(entropyLab.err1,'','Simulate 50 generate succeeds');
    assert(entropyLab.phrase1.split(/\s+/).length===12,'Simulate 50 gives 12 words');
    assert(/^0x[0-9a-f]{64}$/.test(entropyLab.salt),'mixed mode shows a 64-hex salt');
    assert.equal(entropyLab.salt2,entropyLab.salt,'saved salt appears in provenance');
    assert.equal(entropyLab.phrase2,entropyLab.phrase1,'saved salt replays the same mixed-mode phrase');
    assert.notEqual(entropyLab.phrase3,entropyLab.phrase1,'a different salt gives a different phrase');
    assert.match(entropyLab.badErr,/Salt must be 64 hex/,'invalid saved salt is rejected');
    console.log('PASS Simulate 50 and saved-salt replay');

    // Restore practice cards live in Advanced practice and use only the public fixture.
    const restore=await evaluate(`(async()=>{
      document.querySelector('[data-tab="experiments"]').click();
      const wait=async(fn,ms=4000)=>{const end=Date.now()+ms;while(Date.now()<end){if(fn())return true;await new Promise(r=>setTimeout(r,30));}return false;};
      const out=document.getElementById('restoreGuideOut');
      await wait(()=>out.textContent.includes('bc1qcr8te'));
      document.getElementById('restoreGuideChange').value='passphrase';
      document.getElementById('restoreGuideChange').dispatchEvent(new Event('change',{bubbles:true}));
      await wait(()=>out.textContent.includes('bc1qv5rm'));
      const guidePass=out.textContent;
      document.getElementById('restoreGuideChange').value='coinEth';
      document.getElementById('restoreGuideChange').dispatchEvent(new Event('change',{bubbles:true}));
      await wait(()=>out.textContent.includes('0x9858Ef'));
      const guideEth=out.textContent;
      document.getElementById('restoreGuideChange').value='badword';
      document.getElementById('restoreGuideChange').dispatchEvent(new Event('change',{bubbles:true}));
      await wait(()=>out.textContent.includes('checksum'));
      const guideBad=out.textContent;
      const testOut=document.getElementById('testRestoreOut');
      document.getElementById('testRestoreChange').value='none';
      document.getElementById('testRestoreRun').click();
      await wait(()=>testOut.textContent.includes('Restore matches'));
      const testNone=testOut.textContent;
      document.getElementById('testRestoreChange').value='passphrase';
      document.getElementById('testRestoreChange').dispatchEvent(new Event('change',{bubbles:true}));
      await wait(()=>testOut.textContent.includes('Fingerprint and address both differ'));
      const testPass=testOut.textContent;
      document.getElementById('testRestoreChange').value='purpose44';
      document.getElementById('testRestoreChange').dispatchEvent(new Event('change',{bubbles:true}));
      await wait(()=>testOut.textContent.includes('fingerprint matches but the address differs'));
      const test44=testOut.textContent;
      return {guidePass:guidePass,guideEth:guideEth,guideBad:guideBad,testNone:testNone,testPass:testPass,test44:test44};
    })()`);
    assert(restore.guidePass.includes('bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'),'restore guide baseline address');
    assert(restore.guidePass.includes('bc1qv5rmq0kt9yz3pm36wvzct7p3x6mtgehjul0feu'),'restore guide passphrase address');
    assert(restore.guideEth.includes('0x9858EfFD232B4033E47d90003D41EC34EcaEda94'),'restore guide Ethereum address');
    assert(restore.guideBad.includes('checksum'),'restore guide checksum failure');
    assert(restore.testNone.includes('0x73c5da0a') && restore.testNone.includes('bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'),'test restore records fingerprint and address');
    assert(restore.testPass.includes('0xb4e3f5ed') && restore.testPass.includes('bc1qv5rmq0kt9yz3pm36wvzct7p3x6mtgehjul0feu'),'test restore passphrase mismatch');
    assert(restore.test44.includes('1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA'),'test restore purpose mismatch');
    console.log('PASS restore guide and test-restore comparison');

    // Tree inspector: chain-specific label, full xprv/xpub and copy failure feedback.
    const tree=await evaluate(`(async()=>{
      document.querySelector('[data-tab="derive"]').click();
      document.getElementById('seedBarClear').click();
      const phrase='abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
      const mn=document.getElementById('mnemonic');mn.value=phrase;mn.dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('treeBuildBtn').click();
      const choose=(p)=>{const n=[...document.querySelectorAll('.tree-node')].find(n=>n.getAttribute('data-path')===p);if(n)n.click();return !!n;};
      const found=choose("m/84'/0'/0'/0/0");
      const info=document.getElementById('treeInfo');
      for(let i=0;i<100;i++){if(info.textContent.includes('xprv'))break;await new Promise(r=>setTimeout(r,20));}
      const text=info.textContent;
      const xprv=document.getElementById('tree-info-xprv')?document.getElementById('tree-info-xprv').textContent:'';
      const xpub=document.getElementById('tree-info-xpub')?document.getElementById('tree-info-xpub').textContent:'';
      Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true});
      const btn=info.querySelector('[data-tree-copy="tree-info-xprv"]');if(btn)btn.click();
      await new Promise(r=>setTimeout(r,20));
      const toast=document.getElementById('toast').textContent;
      delete navigator.clipboard;
      return {found:found,text:text,xprv:xprv,xpub:xpub,toast:toast};
    })()`);
    assert.equal(tree.found,true,'tree Native SegWit leaf exists');
    assert(tree.text.includes('Bitcoin') && tree.text.includes('Native SegWit'),'tree shows Bitcoin label');
    assert(!tree.text.includes('EVM address'),'tree does not call a Bitcoin node EVM');
    assert(tree.xprv.startsWith('xprv') && tree.xprv.length>100,'tree shows full xprv');
    assert(tree.xpub.startsWith('xpub') && tree.xpub.length>100,'tree shows full xpub');
    assert.match(tree.toast,/Copy failed/,'tree copy failure shows toast');
    await evaluate(`document.getElementById('seedBarClear').click()`);
    console.log('PASS tree chain address, full extended keys and copy feedback');

    // Address decoder and trust/offline links in the Blockchain guide.
    const decoder=await evaluate(`(async()=>{
      document.querySelector('[data-tab="guide"]').click();
      const input=document.getElementById('addressDecoderInput');
      const out=document.getElementById('addressDecoderOut');
      const run=async(text)=>{input.value=text;document.getElementById('addressDecoderBtn').click();await new Promise(r=>setTimeout(r,20));return out.textContent;};
      const native=await run('bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu');
      const taproot=await run('bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr');
      const evm=await run('0x9858EfFD232B4033E47d90003D41EC34EcaEda94');
      const sol=await run('HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk');
      const bad=await run('bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyv');
      const wifText=await run(utxoWIF('0x'+'11'.repeat(32),0x80));
      document.getElementById('homeTrustLink').click();
      const viewAfterTrust=document.body.dataset.view;
      document.querySelector('[data-tab="derive"]').click();
      document.getElementById('offlineBadgeLink').click();
      const viewAfterBadge=document.body.dataset.view;
      return {native:native,taproot:taproot,evm:evm,sol:sol,bad:bad,wif:wifText,viewAfterTrust:viewAfterTrust,viewAfterBadge:viewAfterBadge};
    })()`);
    assert(decoder.native.includes('P2WPKH') && decoder.native.includes('valid (bech32)'),'decoder native SegWit');
    assert(decoder.taproot.includes('P2TR (Taproot)') && decoder.taproot.includes('bech32m'),'decoder Taproot');
    assert(decoder.evm.includes('EVM hex address') && decoder.evm.includes('EIP-55'),'decoder EVM checksum');
    assert(decoder.sol.includes('Solana address') && decoder.sol.includes('no checksum'),'decoder Solana');
    assert(decoder.bad.includes('Bech32 checksum does not match'),'decoder invalid checksum');
    assert(decoder.wif.includes('WIF private key'),'decoder warns on a WIF private key');
    assert.equal(decoder.viewAfterTrust,'about','Home trust link opens About');
    assert.equal(decoder.viewAfterBadge,'about','Header offline badge opens About');
    // Verification link goes to the existing Learn checks.
    await evaluate(`document.querySelector('[data-tab="about"]').click();document.getElementById('openVerifyFromTrust').click()`);
    for(let i=0;i<100;i++){if(await evaluate(`document.body.dataset.view==='learn' && document.getElementById('learnVerifyHost').textContent.includes('PASS')`))break;await pause(30);}
    assert.equal(await evaluate(`document.body.dataset.view`),'learn','verification link opens Learn');
    assert((await evaluate(`document.getElementById('learnVerifyHost').textContent`)).includes('PASS'),'verification checks render from trust link');
    console.log('PASS address decoder, trust links and verification shortcut');
   }
   if(mode==='healthy'){
    // Editing while Learn is hidden must not derive; opening Learn refreshes once.
    await evaluate(`(()=>{document.querySelector('[data-tab="derive"]').click();window.__ksCounts.fromMnemonic=0;window.__ksCounts.seed=0;const mn=document.getElementById('mnemonic');mn.value='abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';mn.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await pause(300);
    const hiddenCounts=await evaluate(`Object.assign({},window.__ksCounts)`);
    assert.equal(hiddenCounts.fromMnemonic,0,'hidden Learn edit fromMnemonic');
    assert.equal(hiddenCounts.seed,0,'hidden Learn edit must not expand seed');
    await evaluate(`document.querySelector('[data-tab="learn"]').click()`);
    for(let i=0;i<100;i++){if(await evaluate(`document.getElementById('learnChainGrid').textContent.includes('0x9858') || document.getElementById('learnChainGrid').textContent.includes('bc1qcr8')`))break;await pause(30);}
    const shownCounts=await evaluate(`Object.assign({},window.__ksCounts)`);
    assert.equal(shownCounts.fromMnemonic,0,'Learn reopen fromMnemonic');
    assert.equal(shownCounts.seed,1,'Learn reopen expands the new seed once');
    assert.equal(await evaluate(`document.getElementById('learnChainGrid').textContent.includes('0x9858')`),true,'Learn grid uses canonical EVM address');
    await evaluate(`document.getElementById('learnVerifyHost').scrollIntoView({block:'center'})`);
    for(let i=0;i<100;i++){if(await evaluate(`document.getElementById('learnVerifyHost').textContent.includes('PASS')`))break;await pause(30);}
    const verifyText=await evaluate(`document.getElementById('learnVerifyHost').textContent`);
    assert(verifyText.includes('PASS') && !verifyText.includes('FAIL'),'Learn self-verification badges appear when scrolled into view: '+verifyText.slice(0,80));
    assert.deepEqual(await evaluate('window.__cspViolations'),[],'CSP violations after all interactions');
    for(const [theme,width] of [['light',1200],['dark',390]]){
     await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
     await evaluate(`applyTheme(${JSON.stringify(theme)})`);
     await evaluate(`document.getElementById('recoveryDetective').scrollIntoView({block:'start'})`);
     await pause(400); // Let the existing theme transition finish before inspecting pixels.
     assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth+1`),true,'page fits '+width);
     if(process.env.SCREENSHOT_DIR){
      fs.mkdirSync(process.env.SCREENSHOT_DIR,{recursive:true});
      const shot=await send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(process.env.SCREENSHOT_DIR,'learn-'+theme+'.png'),Buffer.from(shot.data,'base64'));
     }
    }
    // Path Puzzle in Advanced practice.
    await send('Page.navigate',{url:pathToFileURL(path.join(root,'index.html')).href});
    for(let i=0;i<100;i++){if(await evaluate(`document.readyState==='complete'`))break;await pause(50);}
    await evaluate(`document.querySelector('[data-tab="experiments"]').click()`);
    await pause(150);
    const puzzle=await evaluate(`(()=>{const host=document.getElementById('pathPuzzleHost');const btn=[...host.querySelectorAll('button')].find(b=>b.textContent.includes('Generate'));btn.click();const rows=[...host.querySelectorAll('.kv-row')].map(r=>r.textContent);return {rows:rows,status:host.querySelector('.status').textContent};})()`);
    assert(puzzle.rows.some(r=>r.includes("m/") && r.includes("'/" )),"Path Puzzle generates a derivation path");
    assert(puzzle.rows.some(r=>r.includes('Salt') && /[0-9a-f]{64}/.test(r)),"Path Puzzle shows 64-hex salt");
    assert(puzzle.rows.some(r=>r.includes('Commitment') && /[0-9a-f]{64}/.test(r)),"Path Puzzle shows 64-hex commitment");
    assert.equal(await evaluate(`window.__cspViolations.length`),0,'Path Puzzle CSP clean');
    console.log('PASS Path Puzzle offline card');

    // Wallet Lab: offline address formats and local signing.
    await send('Page.navigate',{url:pathToFileURL(path.join(root,'labs','wallet-lab.html')).href});
    for(let i=0;i<100;i++){if(await evaluate(`document.readyState==='complete'`))break;await pause(50);}
    const wallet=await evaluate(`(()=>{document.getElementById('walletSampleBtn').click();document.getElementById('walletFormatBtn').click();const fmt=document.getElementById('walletFormatOut').textContent;document.getElementById('signSampleBtn').click();document.getElementById('signReviewBtn').click();const rev=document.getElementById('signReviewOut').textContent;const rows=[...document.querySelectorAll('#signReviewOut .kv-row')].map(r=>r.textContent);const before=document.getElementById('signSignOut').value;document.getElementById('signSignBtn').click();return {fmt:fmt,rev:rev,rows:rows,before:before,raw:document.getElementById('signSignOut').value,status:document.getElementById('signStatus').textContent,csp:window.__cspViolations.slice()};})()`);
    assert(wallet.fmt.includes('1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH') && wallet.fmt.includes('bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'),'Wallet Lab derives key 1 formats');
    assert(wallet.rev.includes('Fee5000 sats') && wallet.before==='','Wallet Lab review shows fee and waits for sign');
    assert(wallet.rows.some(r=>r.includes('Input 1') && r.includes('bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4') && r.includes('150000 sats') && r.includes('sequence')),'Wallet Lab review shows input details and sequence');
    assert(wallet.rows.some(r=>r.includes('Locktime') && r.includes('0')),'Wallet Lab review shows locktime');
    assert(wallet.rows.some(r=>r.includes('RBF signal') && r.includes('yes')),'Wallet Lab review shows RBF signal');
    assert(wallet.rows.some(r=>r.includes('Output 1') && r.includes('(p2wpkh)')),'Wallet Lab review shows output type');
    assert(wallet.rev.includes('cannot verify them on chain'),'Wallet Lab review warns input values are unverified');
    assert(wallet.raw.startsWith('010000000001') && wallet.raw.length>200,'Wallet Lab signs sample offline');
    assert(wallet.status.includes('Nothing was sent'),'Wallet Lab states no network send');
    assert.deepEqual(wallet.csp,[],'Wallet Lab CSP clean');
    const signet=await evaluate(`(()=>{
      document.getElementById('signRequestInput').value=JSON.stringify({version:1,network:'signet',rbf:false,locktime:0,inputs:[{txid:'11'.repeat(32),vout:0,value:150000,address:'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx',type:'p2wpkh'}],outputs:[{address:'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx',value:145000}]});
      document.getElementById('signRequestInput').dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('signKeyInput').value='cMahea7zqjxrtgAbB7LSGbcQUr1uX1ojuat9jZodMN87JcbXMTcA';
      document.getElementById('signKeyInput').dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('signReviewBtn').click();
      document.getElementById('signSignBtn').click();
      return {status:document.getElementById('signStatus').textContent,rawLength:document.getElementById('signSignOut').value.length};
    })()`);
    assert(signet.status.includes('Signed locally') && signet.rawLength>200,'Wallet Lab signs signet request with testnet WIF');
    console.log('PASS Wallet Lab formats and offline signing');

    // EVM and Solana offline signers on the same Offline signer tab.
    const evmSepoliaRaw='0x02f87583aa36a780843b9aca008504a817c80082520894000000000000000000000000000000000000dead87038d7ea4c6800080c001a05f7b2e71c6123e18eeadaa064bb1507b6f33eaf8121619441ccd2174a90d7928a01a07ecf2702d72d36e0211253a6ae52d591730fda2a78ffbffd9ea4d6edbb9a7';
    const evmSepoliaHash='0x05cbf8a10a55ec04789d88c65814b4b87503fa14ce4e0f2e04544536b36eb03e';
    const evmSepoliaDigest='0x7a492d4833224c0a7cea8b705caecf76c55334955851fe9988e9b03b2554f26f';
    const evmEip155Key='0x'+'46'.repeat(32);
    const evmEip155Raw='0xf86c098504a817c800825208943535353535353535353535353535353535353535880de0b6b3a76400008025a028ef61340bd939bc2195fe537567866003e1a15d3c71ff63e1590620aa636276a067cbe9d8997f761aecb703304b3800ccf555c9f3dc64214b297fb1966a3b6d83';
    const evmEip155Hash='0x33469b22e9f636356c4160a87eb19df52b7412e8eac32a4a55ffe88ea8350788';
    const evmEip155Digest='0xdaf5a779ae972f972197303d7b574746c7ef83eadac0f2791ad23db92e4c8e53';
    const solMainTransaction='AVJLDdgXziFLc+qJX4+JedLThWVyFyC25yoMoeAbXKMzNRUO7k5f4M/GIfe9wuJCLz3IWVr5wZ2SRGHKOp4NIAIBAAED8DYnYkanW53jNJ7UKxXiMvZRj8IPX81PHWToH5vSWPcXy3n7K0Eg8rHsZeQZjW4Iso6BP+sB5KQAg5uF4YCAzgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIBAgIAAQwCAAAAFc1bBwAAAAA=';
    const solMainSignature='2eRobxfVCSsirqiLY41bn49WpNVs5hqai4LmtxRMHwk7gMaC35mpWcy1U7DoEi5rTG9n5XxM8RfdTq9ar4a3gbr9';
    const signers=await evaluate(`(async()=>{
      const out={};
      const storageBefore=JSON.stringify(Object.entries(localStorage));
      let netCalls=0;
      const realFetch=window.fetch, realBeacon=navigator.sendBeacon, RealWS=window.WebSocket;
      window.fetch=function(){netCalls++;return Promise.reject(new Error('network blocked'));};
      if(realBeacon)navigator.sendBeacon=function(){netCalls++;return false;};
      window.WebSocket=function(){netCalls++;throw new Error('network blocked');};
      document.getElementById('walletTabSigner').click();
      out.topTabsVisible=document.getElementById('walletTabFormats').offsetParent!==null && document.getElementById('walletTabSigner').classList.contains('active');
      out.chainButtons=[...document.querySelectorAll('[data-signer-chain]')].map(b=>b.textContent.trim());
      out.btcDefault=!document.querySelector('[data-signer-panel="btc"]').hidden;
      document.getElementById('signerChainEvm').click();
      out.evmShown=!document.querySelector('[data-signer-panel="evm"]').hidden && document.querySelector('[data-signer-panel="btc"]').hidden;
      out.evmSampleFirst=!!(document.getElementById('evmSampleBtn').compareDocumentPosition(document.getElementById('evmReviewBtn')) & Node.DOCUMENT_POSITION_FOLLOWING);
      document.getElementById('evmSampleBtn').click();
      out.mainnetLockedButton=document.getElementById('evmMainnetBtn').disabled;
      document.getElementById('evmPublicKeyBtn').click();
      document.getElementById('evmReviewBtn').click();
      out.evmReview=document.getElementById('evmReviewOut').textContent;
      out.evmSignEnabled=!document.getElementById('evmSignBtn').disabled;
      document.getElementById('evmSignBtn').click();
      for(let i=0;i<120;i++){if(document.getElementById('evmSignOut').value||document.getElementById('evmStatus').textContent.includes('Error')||document.getElementById('evmStatus').textContent.includes('changed'))break;await new Promise(r=>setTimeout(r,20));}
      out.evmRaw=document.getElementById('evmSignOut').value;
      out.evmHash=document.getElementById('evmCopyHost').textContent;
      out.evmStatus=document.getElementById('evmStatus').textContent;
      // locked mainnet chain id is rejected
      const chain=document.getElementById('evmChainId');chain.value='1';chain.dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('evmReviewBtn').click();
      out.mainnetLockMessage=document.getElementById('evmStatus').textContent;
      out.mainnetLockedReview=document.getElementById('evmReviewOut').textContent==='' && document.getElementById('evmSignBtn').disabled;
      // unlock mainnet and sign the canonical EIP-155 vector
      document.getElementById('evmShowMainnet').checked=true;document.getElementById('evmShowMainnet').dispatchEvent(new Event('change',{bubbles:true}));
      out.mainnetButtonEnabled=!document.getElementById('evmMainnetBtn').disabled;
      document.getElementById('evmMainnetBtn').click();
      const set=(id,v)=>{const el=document.getElementById(id);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};
      set('evmTxType','0');set('evmNonce','9');set('evmTo','0x3535353535353535353535353535353535353535');set('evmValue','1000000000000000000');set('evmGasLimit','21000');set('evmGasPrice','20000000000');set('evmData','0x');set('evmKeyInput','${'0x'+'46'.repeat(32)}');
      document.getElementById('evmReviewBtn').click();
      out.eip155Review=document.getElementById('evmReviewOut').textContent;
      document.getElementById('evmSignBtn').click();
      for(let i=0;i<120;i++){if(document.getElementById('evmSignOut').value)break;await new Promise(r=>setTimeout(r,20));}
      out.eip155Raw=document.getElementById('evmSignOut').value;
      out.eip155Hash=document.getElementById('evmCopyHost').textContent;
      // WIF is rejected with a plain message
      document.getElementById('evmClearBtn').click();
      document.getElementById('evmKeyInput').value='KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd7M7rFU73sVHnoWn';document.getElementById('evmKeyInput').dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('evmSampleBtn').click();
      document.getElementById('evmPublicKeyBtn').click();
      document.getElementById('evmKeyInput').value='KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd7M7rFU73sVHnoWn';
      document.getElementById('evmKeyInput').dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('evmReviewBtn').click();
      out.wifMessage=document.getElementById('evmStatus').textContent;
      // Solana sample, review and sign
      document.getElementById('signerChainSolana').click();
      out.solShown=!document.querySelector('[data-signer-panel="solana"]').hidden && document.querySelector('[data-signer-panel="evm"]').hidden;
      out.solSampleFirst=!!(document.getElementById('solSampleBtn').compareDocumentPosition(document.getElementById('solReviewBtn')) & Node.DOCUMENT_POSITION_FOLLOWING);
      out.solMainnetDisabled=document.querySelector('#solNetwork option[value="mainnet"]').disabled;
      document.getElementById('solSampleBtn').click();
      out.feePayer=document.getElementById('solFeePayer').textContent.trim();
      document.getElementById('solReviewBtn').click();
      out.solReview=document.getElementById('solReviewOut').textContent;
      out.solSignEnabled=!document.getElementById('solSignBtn').disabled;
      document.getElementById('solSignBtn').click();
      for(let i=0;i<120;i++){if(document.getElementById('solSignOut').value)break;await new Promise(r=>setTimeout(r,20));}
      out.solTransaction=document.getElementById('solSignOut').value;
      out.solSignature=document.getElementById('solSignatureOut').value;
      out.solStatus=document.getElementById('solStatus').textContent;
      out.solCopy=document.getElementById('solCopyHost').textContent;
      document.getElementById('solClearBtn').click();
      out.solCleared=document.getElementById('solSignOut').value==='' && document.getElementById('solSignatureOut').value==='' && document.getElementById('solReviewOut').textContent==='' && document.getElementById('solKeyInput').value==='';
      out.storageUnchanged=storageBefore===JSON.stringify(Object.entries(localStorage));
      out.netCalls=netCalls;
      out.csp=window.__cspViolations.slice();
      window.fetch=realFetch; if(realBeacon)navigator.sendBeacon=realBeacon; window.WebSocket=RealWS;
      return out;
    })()`);
    assert.equal(signers.topTabsVisible,true,'top lab tabs stay visible on Offline signer');
    assert.deepEqual(signers.chainButtons,['Bitcoin: paste a request','EVM: type the request','Solana: type the request'],'Offline signer has a chain switch');
    assert.equal(signers.btcDefault,true,'Bitcoin signing is first');assert.equal(signers.evmShown,true);assert.equal(signers.solShown,true);
    assert.equal(signers.evmSampleFirst,true,'EVM sample comes before review');assert.equal(signers.mainnetLockedButton,true,'EVM mainnet preset starts locked');
    assert(signers.evmReview.includes('Sepolia') && signers.evmReview.includes('11155111') && signers.evmReview.includes('EIP-1559') && signers.evmReview.includes('0x9858EfFD232B4033E47d90003D41EC34EcaEda94') && signers.evmReview.includes(evmSepoliaDigest),'EVM review shows network, sender and digest');
    assert(signers.evmReview.includes('No extra data'),'empty calldata is named');
    assert.equal(signers.evmSignEnabled,true);assert.equal(signers.evmRaw,evmSepoliaRaw,'EVM UI matches official Sepolia vector');assert(signers.evmHash.includes(evmSepoliaHash),'EVM UI shows official hash');assert(signers.evmStatus.includes('Nothing was sent'),'EVM signer says nothing was sent');
    assert(signers.mainnetLockMessage.includes('locked'),'locked chain ID 1 is rejected');assert.equal(signers.mainnetLockedReview,true);assert.equal(signers.mainnetButtonEnabled,true);
    assert(signers.eip155Review.includes(evmEip155Digest) && signers.eip155Review.includes('0x9d8A62f656a8d1615C1294fd71e9CFb3E4855A4F'),'EVM EIP-155 review shows digest and sender');
    assert.equal(signers.eip155Raw,evmEip155Raw,'EVM UI matches canonical EIP-155 raw transaction');assert(signers.eip155Hash.includes(evmEip155Hash),'EVM EIP-155 hash');
    assert(signers.wifMessage.includes('WIF key is a Bitcoin format'),'EVM rejects WIF with a plain message');
    assert.equal(signers.solSampleFirst,true,'Solana sample comes before review');assert.equal(signers.solMainnetDisabled,true,'Solana mainnet label starts disabled');
    assert.equal(signers.feePayer,'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk','Solana fee payer derives from key');
    assert(signers.solReview.includes('HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk') && signers.solReview.includes('System transfer') && signers.solReview.includes('Message byte length150') && signers.solReview.includes('cannot look up or check a fresh blockhash'),'Solana review shows fields and blockhash limit');
    assert.equal(signers.solSignEnabled,true);assert.equal(signers.solTransaction,solMainTransaction,'Solana UI matches official web3.js transaction');assert.equal(signers.solSignature,solMainSignature,'Solana UI matches official signature');assert(signers.solStatus.includes('Nothing was sent'),'Solana signer says nothing was sent');assert(signers.solCopy.includes(solMainSignature));
    assert.equal(signers.solCleared,true,'Solana clear removes outputs');assert.equal(signers.storageUnchanged,true,'signers never write storage');assert.equal(signers.netCalls,0,'signers make no fetch, beacon or WebSocket calls');assert.deepEqual(signers.csp,[],'signer CSP clean');assert(!signers.evmReview.includes('[object Object]')&&!signers.solReview.includes('[object Object]'),'signing views render no [object Object]');
    console.log('PASS EVM and Solana offline signers match official vectors without storage or network');

    // Protocol Lab: three live simulations render and interact locally.
    await send('Page.navigate',{url:pathToFileURL(path.join(root,'labs','simulators.html')).href});
    for(let i=0;i<100;i++){if(await evaluate(`document.readyState==='complete' && document.getElementById('txSimHost').children.length>0 && document.getElementById('atomicSwapHost').children.length>0 && document.getElementById('dexSwapHost').children.length>0`))break;await pause(50);}
    const sim=await evaluate(`(()=>{const tx=document.getElementById('txSimHost');const btns=[...tx.querySelectorAll('button')];const broadcast=btns.find(b=>b.textContent.includes('Broadcast'));broadcast.click();const mine=btns.find(b=>b.textContent.includes('Mine mock block'));mine.click();const atomic=document.getElementById('atomicSwapHost');const dex=document.getElementById('dexSwapHost');return {tx:tx.textContent,atomic:atomic.textContent,dex:dex.textContent,csp:window.__cspViolations.slice(),errors:window.__errs||[]};})()`);
    assert(sim.tx.includes('SIMTX') && /Mempool|mempool/.test(sim.tx),'Sweep/RBF simulator runs');
    assert(sim.atomic.includes('SIM-BTC') && sim.atomic.includes('SIM-ALT'),'Atomic swap simulator renders');
    assert(sim.dex.includes('SIM-A') && sim.dex.includes('SIM-B'),'DEX simulator renders');
    assert.deepEqual(sim.csp,[],'Protocol Lab CSP clean');
    console.log('PASS Protocol Lab local simulators');

    // Transaction Lab: Bitcoin request flow with mocked fetch, raw decoders and chain check.
    await send('Page.navigate',{url:pathToFileURL(path.join(root,'labs','transactions.html')).href});
    for(let i=0;i<100;i++){if(await evaluate(`document.readyState==='complete'`))break;await pause(50);}
    const txLab=await evaluate(`(async()=>{
      const out={};
      const calls=[];const realFetch=window.fetch;
      window.fetch=async function(url,opts){
        calls.push(String(url));
        if(String(url).includes('/address/') && String(url).includes('/utxo')) return new Response(JSON.stringify([{txid:'aa'.repeat(32),vout:0,value:100000,status:{confirmed:true}}]),{status:200,headers:{'Content-Type':'application/json'}});
        if(String(url).includes('/fees/recommended')) return new Response(JSON.stringify({fastestFee:8,halfHourFee:6}),{status:200,headers:{'Content-Type':'application/json'}});
        return realFetch(url,opts);
      };
      document.getElementById('txBtcNetwork').value='testnet';
      document.getElementById('txBtcNetwork').dispatchEvent(new Event('change',{bubbles:true}));
      document.getElementById('txBtcFrom').value='tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx';
      document.getElementById('txBtcFetchBtn').click();
      for(let i=0;i<60;i++){if(document.getElementById('txBtcUtxoList').textContent.includes('100000'))break;await new Promise(r=>setTimeout(r,20));}
      out.fetchStatus=document.getElementById('txBtcFetchStatus').textContent;
      out.utxo=document.getElementById('txBtcUtxoList').textContent;
      out.calls=calls.length;
      document.getElementById('txBtcMode').value='sweep';
      document.getElementById('txBtcDest').value='tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx';
      document.getElementById('txBtcBuildBtn').click();
      out.request=document.getElementById('txBtcRequestOut').value;
      out.composeStatus=document.getElementById('txBtcComposeStatus').textContent;
      out.composeNote=document.getElementById('txBtcComposeOut').textContent;
      // EVM decode and chain match. Pre-check confirmation to prove review clears it.
      const w=new ethers.Wallet('0x'+'11'.repeat(32));
      const raw=await w.signTransaction({type:2,chainId:11155111,nonce:1,to:'0x9858EfFD232B4033E47d90003D41EC34EcaEda94',value:ethers.utils.parseEther('0.001'),gasLimit:21000,maxFeePerGas:ethers.utils.parseUnits('20','gwei'),maxPriorityFeePerGas:ethers.utils.parseUnits('1','gwei')});
      document.getElementById('txEvmNetwork').value='sepolia';
      document.getElementById('txEvmRawInput').value=raw;
      document.getElementById('txEvmConfirm').click();
      document.getElementById('txEvmReviewBtn').click();
      out.evmStatus=document.getElementById('txEvmReviewStatus').textContent;
      out.evmOut=document.getElementById('txEvmReviewOut').textContent;
      out.evmConfirmAfterReview=document.getElementById('txEvmConfirm').checked;
      out.evmDisabledBefore=document.getElementById('txEvmBroadcastBtn').disabled;
      document.getElementById('txEvmConfirm').click();
      out.evmDisabledAfter=document.getElementById('txEvmBroadcastBtn').disabled;
      // Bitcoin raw decode with a locally signed test transaction. Pre-check confirmation too.
      const req={network:'mainnet',inputs:[{txid:'11'.repeat(32),vout:0,value:100000,address:'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4',type:'p2wpkh'}],outputs:[{address:'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu',value:90000}]};
      const signed=btcSignTransaction(req,'0x'+'00'.repeat(31)+'01',{compressed:true});
      out.btcTxid=signed.txid;
      document.getElementById('txBtcBroadcastNetwork').value='mainnet';
      document.getElementById('txBtcRawInput').value=signed.rawTx;
      document.getElementById('txBtcConfirm').click();
      document.getElementById('txBtcReviewBtn').click();
      out.btcConfirmAfterReview=document.getElementById('txBtcConfirm').checked;
      out.btcDisabledBefore=document.getElementById('txBtcBroadcastBtn').disabled;
      out.btcStatus=document.getElementById('txBtcReviewStatus').textContent;out.btcOut=document.getElementById('txBtcReviewOut').textContent;
      // Solana review also clears a pre-checked confirmation.
      const solBytes=new Uint8Array(66); solBytes[0]=1;
      let solBin=''; for(const b of solBytes) solBin+=String.fromCharCode(b);
      document.getElementById('txSolRawInput').value=btoa(solBin);
      document.getElementById('txSolConfirm').click();
      document.getElementById('txSolReviewBtn').click();
      out.solStatus=document.getElementById('txSolReviewStatus').textContent;
      out.solConfirmAfterReview=document.getElementById('txSolConfirm').checked;
      out.solDisabledBefore=document.getElementById('txSolBroadcastBtn').disabled;
      out.solOut=document.getElementById('txSolReviewOut').textContent;
      return out;
    })()`);
    assert(txLab.calls===2 && /Loaded 1 UTXO/.test(txLab.fetchStatus),'Transaction Lab mocked UTXO and fee fetch');
    assert(txLab.request.includes('"network": "testnet"') && txLab.request.includes('tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'),'Transaction Lab builds testnet sweep request');
    assert(txLab.composeStatus.includes('Signing request built'),'Transaction Lab compose status');
    assert(txLab.composeNote.includes('provider claims'),'Transaction Lab warns provider data is unverified');
    assert(txLab.evmStatus.includes('chain ID matched') && txLab.evmOut.includes('Ethereum Sepolia') && txLab.evmOut.includes('chain 11155111'),'EVM decode and chain ID check');
    assert.equal(txLab.evmConfirmAfterReview,false,'EVM review clears pre-checked confirmation');
    assert.equal(txLab.evmDisabledBefore,true,'EVM broadcast disabled before confirmation');
    assert.equal(txLab.evmDisabledAfter,false,'EVM broadcast enabled after confirmation');
    assert.equal(txLab.btcConfirmAfterReview,false,'Bitcoin review clears pre-checked confirmation');
    assert.equal(txLab.btcDisabledBefore,true,'Bitcoin broadcast disabled after review before confirmation');
    assert(txLab.btcStatus.includes('Decoded locally') && txLab.btcOut.includes(txLab.btcTxid),'Bitcoin raw decode');
    assert(txLab.solStatus.includes('Encoding validated') && txLab.solOut.includes('Signatures'),'Solana encoding review');
    assert(txLab.solOut.includes('1'.repeat(64)) && !txLab.solOut.includes('1'.repeat(65)),'Solana all-zero signature encodes to 64 ones');
    assert.equal(txLab.solConfirmAfterReview,false,'Solana review clears pre-checked confirmation');
    assert.equal(txLab.solDisabledBefore,true,'Solana broadcast disabled before confirmation');
    assert.equal(await evaluate(`window.__cspViolations.length`),0,'Transaction Lab CSP clean');
    console.log('PASS Transaction Lab compose, EVM review and Bitcoin broadcast review');

    // Phase 1: visible bugs, passphrase controls and copy checks.
    await send('Page.navigate',{url:pathToFileURL(path.join(root,'index.html')).href});
    for(let i=0;i<120;i++){if(await evaluate(`document.readyState==='complete' && !!document.querySelector('nav.app-nav .nav-menu')`))break;await pause(50);}
    const p1=await evaluate(`(async()=>{
      const out={};
      document.querySelector('[data-tab="derive"]').click();
      const pass=document.getElementById('bip39Pass');
      const field=pass.closest('.secret-field');
      const btn=document.querySelector('[data-secret-toggle="bip39Pass"]');
      out.passWidth=pass.getBoundingClientRect().width;
      out.passHeight=pass.getBoundingClientRect().height;
      out.fieldWidth=field.getBoundingClientRect().width;
      out.passTypeBefore=pass.type;
      btn.click();out.passTypeShown=pass.type;out.passBtnShown=btn.textContent;out.passPressed=btn.getAttribute('aria-pressed');
      btn.click();out.passTypeBack=pass.type;out.passBtnBack=btn.textContent;
      const brain=document.getElementById('brainBip39Pass');
      const bbtn=document.querySelector('[data-secret-toggle="brainBip39Pass"]');
      bbtn.click();out.brainTypeShown=brain.type;out.brainBtnShown=bbtn.textContent;bbtn.click();
      out.qrHidden=getComputedStyle(document.getElementById('qrHost')).display;
      out.placeholder=document.getElementById('address').textContent.trim();
      out.toggleLabels=[...document.querySelectorAll('.dev-mode-toggle')].map(l=>l.textContent.trim().replace(/\\s+/g,' '));
      out.hintBefore=getComputedStyle(document.getElementById('ownRandomnessHint')).display;
      const own=document.getElementById('expertModeToggle');own.checked=true;own.dispatchEvent(new Event('change',{bubbles:true}));
      out.hintOn=getComputedStyle(document.getElementById('ownRandomnessHint')).display;
      own.checked=false;own.dispatchEvent(new Event('change',{bubbles:true}));
      out.hintOff=getComputedStyle(document.getElementById('ownRandomnessHint')).display;
      out.wordButtons=[document.getElementById('find12thBtn').textContent.trim(),document.getElementById('find24thBtn').textContent.trim()];
      out.advancedTitle=document.querySelector('[data-content="experiments"] h2').textContent.trim();
      out.brainWarning=document.querySelector('[data-content="brain"] .danger-zone').textContent;
      document.querySelector('[data-tab="course"]').click();
      document.querySelector('.course-row').click();
      const form=document.querySelector('.lesson-check');
      const answerIndex=KEYSENSE_COURSE[0].answer;
      const wrongIndex=(answerIndex+1)%KEYSENSE_COURSE[0].options.length;
      const inputs=[...form.querySelectorAll('input[type=radio]')];
      inputs[wrongIndex].click(); form.querySelector('button[type=submit]').click();
      out.quizWrong={text:form.querySelector('.course-feedback').textContent,correct:form.querySelector('.course-feedback').dataset.correct,correctMarked:form.querySelectorAll('.course-answer')[answerIndex].classList.contains('is-correct'),wrongMarked:inputs[wrongIndex].closest('.course-answer').classList.contains('is-wrong'),tag:form.querySelectorAll('.course-answer')[answerIndex].querySelector('.course-answer-tag')?.textContent||''};
      inputs[answerIndex].click(); form.querySelector('button[type=submit]').click();
      out.quizRight={text:form.querySelector('.course-feedback').textContent,correct:form.querySelector('.course-feedback').dataset.correct,wrongGone:!form.querySelector('.course-answer.is-wrong')};
      document.querySelector('[data-tab="derive"]').click();
      const mn=document.getElementById('mnemonic');mn.value='abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';mn.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('[data-preset="solana"]').click();
      for(let i=0;i<120;i++){const a=document.getElementById('address').textContent.trim();if(a!=='—'&&a!=='Pick a chain above to see the address')break;await new Promise(r=>setTimeout(r,20));}
      document.querySelector('[data-tab="learn"]').click();
      for(let i=0;i<160;i++){if(document.getElementById('learnStep4Live').textContent.includes('Normal:'))break;await new Promise(r=>setTimeout(r,30));}
      out.step4=document.getElementById('learnStep4Live').textContent;
      return out;
    })()`);
    assert(p1.passHeight>=40 && p1.passWidth>p1.fieldWidth*0.6 && p1.brainTypeShown==='text','passphrase fields are full width with working show/hide');
    assert.equal(p1.passTypeBefore,'password');assert.equal(p1.passTypeShown,'text');assert.equal(p1.passBtnShown,'Hide');assert.equal(p1.passPressed,'true');assert.equal(p1.passTypeBack,'password');assert.equal(p1.passBtnBack,'Show');
    assert.equal(p1.brainBtnShown,'Hide');
    assert.equal(p1.qrHidden,'none','empty QR square is hidden before an address exists');
    assert.equal(p1.placeholder,'Pick a chain above to see the address','Seed to address placeholder matches COPY_PLACEHOLDERS copy');
    assert(p1.toggleLabels.includes('Own randomness') && p1.toggleLabels.includes('Advanced path tools') && !p1.toggleLabels.some(t=>/^Expert mode$/.test(t)),'two switches have separate names');
    assert.equal(p1.hintBefore,'none','randomness hint hidden until its switch is on');assert.equal(p1.hintOn,'block');assert.equal(p1.hintOff,'none');
    assert(p1.wordButtons[0].includes('first 11 words') && p1.wordButtons[1].includes('first 23 words'),'word finder buttons state which words they use');
    assert.equal(p1.advancedTitle,'Recovery','Recovery view title');
    assert(p1.brainWarning.includes('Never use this, or any web page, for a real wallet.'),'Brain Wallet warning copy');
    assert(p1.quizWrong.text.startsWith('Not correct. ') && p1.quizWrong.correct==='false' && p1.quizWrong.correctMarked && p1.quizWrong.wrongMarked && p1.quizWrong.tag==='Correct answer','quiz marks a wrong answer and the right option');
    assert(p1.quizRight.text.startsWith('Correct. ') && p1.quizRight.correct==='true' && p1.quizRight.wrongGone,'quiz confirms a correct answer');
    assert(p1.step4.includes("m/84'/0'/0'/0/0") && p1.step4.includes("m/84'/0'/0'/0/0'") && !p1.step4.includes("/501'"),'hardened comparison always uses a Bitcoin path even with Solana loaded');
    console.log('PASS Phase 1 visible bugs, passphrase controls, quiz feedback and copy checks');

    // Phase 2: Start here default, locked menu, shared shell, seed warning and diagnostic.
    await send('Page.navigate',{url:pathToFileURL(path.join(root,'index.html')).href});
    for(let i=0;i<120;i++){if(await evaluate(`document.readyState==='complete' && !!document.querySelector('nav.app-nav .nav-menu')`))break;await pause(50);}
    const p2=await evaluate(`(async()=>{
      const out={};
      out.defaultView=document.body.dataset.view;
      out.hash=location.hash;
      out.startActive=document.querySelector('.tab[data-tab="start"]').classList.contains('active');
      out.seedBarDisplay=getComputedStyle(document.getElementById('seedBar')).display;
      out.startCards=[...document.querySelectorAll('.start-card')].map(a=>a.getAttribute('href'));
      out.startKickers=[...document.querySelectorAll('.start-card .start-kicker')].map(x=>x.textContent.trim());
      out.startTrust=!!document.getElementById('startTrust');
      out.aboutTrust=!!document.querySelector('[data-content="about"] #trustOffline');
      out.devDetails=[...document.querySelectorAll('details.developer-box')].map(d=>({open:d.open,text:d.textContent.slice(0,80)}));
      out.groups=[...document.querySelectorAll('nav.app-nav .nav-section-label')].map(x=>x.textContent.trim());
      out.subgroups=[...document.querySelectorAll('nav.app-nav .nav-subgroup-label')].map(x=>x.textContent.trim());
      out.themeIcons=!!document.querySelector('#themeToggle .theme-icon-sun')&&!!document.querySelector('#themeToggle .theme-icon-moon');
      window.KeySenseNav.applyTheme('light');
      out.themeLight={sun:getComputedStyle(document.querySelector('.theme-icon-sun')).display,moon:getComputedStyle(document.querySelector('.theme-icon-moon')).display};
      const views={};
      for(const tab of ['start','derive','learn','experiments','course','guide','empty','scams','about','vanity','brain']){
        document.querySelector('.tab[data-tab="'+tab+'"]').click();
        views[tab]=getComputedStyle(document.getElementById('seedBar')).display;
      }
      out.seedBarViews=views;
      document.querySelector('[data-tab="empty"]').click();
      document.getElementById('emptyChain').value='sol';
      document.getElementById('emptyWallet').value='ledger';
      document.getElementById('emptyPass').checked=true;
      document.getElementById('emptyIndex').value='2';
      document.getElementById('emptyCheckBtn').click();
      out.diag=document.getElementById('emptyCheckOut').textContent;
      document.querySelector('[data-tab="scams"]').click();
      document.getElementById('poisonExpected').value='0xAbCd1111111111111111111111111111EfGh';
      document.getElementById('poisonReceived').value='0xAbCd2222222222222222222222222222EfGh';
      document.getElementById('poisonCheckBtn').click();
      out.poison=document.getElementById('poisonOut').textContent;
      document.querySelector('[data-tab="start"]').click();
      const calls=[];const realConfirm=window.confirm;window.confirm=(msg)=>{calls.push(msg);return false;};
      const labLink=document.querySelector('nav.app-nav a.nav-item[data-nav="transactions"]');
      const stopNav=event=>event.preventDefault();labLink.addEventListener('click',stopNav);
      labLink.click();
      out.confirmNoSeed=calls.slice();
      const mn=document.getElementById('mnemonic');const oldMn=mn.value;
      mn.value='abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
      mn.dispatchEvent(new Event('input',{bubbles:true}));
      labLink.click();
      out.confirmWithSeed=calls.slice();
      out.stayedAfterCancel=location.pathname.endsWith('/index.html');
      labLink.removeEventListener('click',stopNav);
      mn.value=oldMn;mn.dispatchEvent(new Event('input',{bubbles:true}));
      window.confirm=realConfirm;
      return out;
    })()`);
    assert.equal(p2.defaultView,'start','no hash opens Start here');
    assert.equal(p2.startActive,true,'Start here tab is active by default');
    assert.equal(p2.seedBarDisplay,'none','seed bar hidden on Start here');
    assert.deepEqual(p2.startCards,['#wallet-course','#home','#wallet-empty'],'three Start here choices link to their destinations');
    assert.deepEqual(p2.startKickers,['I am new','I want to try a tool','I am checking something'],'Start here choices use the review wording');
    assert.equal(p2.startTrust,true,'Start here has a trust and verification panel');
    assert.equal(p2.aboutTrust,true,'About holds the trusted offline notes');
    assert(p2.devDetails.length>=2 && p2.devDetails.every(d=>!d.open),'developer notes are closed by default');
    assert(p2.devDetails.some(d=>d.text.includes('Stack')) && p2.devDetails.some(d=>d.text.includes('How encoding works')),'developer boxes hold the toolkit stack and encoding notes');
    assert.deepEqual(p2.groups,['Start here','Learn','Try','Labs','Practise'],'locked menu groups and order');
    assert.deepEqual(p2.subgroups,['Addresses','Sign and send'],'Addresses and Sign and send are menu groupings only');
    assert.equal(p2.themeIcons,true,'theme switch has sun and moon icons');
    assert.notEqual(p2.themeLight.sun,'none');assert.equal(p2.themeLight.moon,'none','light theme shows the sun icon only');
    for(const tab of ['start','course','guide','empty','scams','about','vanity','brain']) assert.equal(p2.seedBarViews[tab],'none',tab+' hides the practice seed bar');
    for(const tab of ['derive','learn','experiments']) assert.equal(p2.seedBarViews[tab],'flex',tab+' shows the practice seed bar');
    assert(p2.diag.includes('Passphrase may differ') && p2.diag.includes('Solana path style') && p2.diag.includes('Address index is above zero'),'empty-wallet diagnostic lists likely causes');
    assert(p2.poison.includes('Lookalike ends, different middle.') && p2.poison.includes('Do not use the received address'),'address poisoning drill detects a lookalike');
    assert.deepEqual(p2.confirmNoSeed,[],'no seed leave warning when no seed exists');
    assert.equal(p2.confirmWithSeed.length,1);assert(p2.confirmWithSeed[0].includes('practice seed'),'leave warning names the practice seed');assert.equal(p2.stayedAfterCancel,true,'cancelled leave warning keeps the page');
    // Existing hash still opens its view, and lab pages share the same shell.
    await send('Page.navigate',{url:pathToFileURL(path.join(root,'index.html')).href+'#home'});
    for(let i=0;i<120;i++){if(await evaluate(`document.readyState==='complete' && document.body.dataset.view==='derive'`))break;await pause(50);}
    assert.equal(await evaluate(`document.body.dataset.view`),'derive','legacy #home hash still opens Seed to address');
    for(const [file,active,badge] of [
      ['labs/wallet-lab.html','Address and Signing Lab','Offline page'],
      ['labs/transactions.html','Transaction Lab','Online only on click'],
      ['labs/simulators.html','Simulators','Offline page']
    ]){
      await send('Page.navigate',{url:pathToFileURL(path.join(root,file)).href});
      for(let i=0;i<120;i++){if(await evaluate(`document.readyState==='complete' && !!document.querySelector('nav.app-nav .nav-menu')`))break;await pause(50);}
      const shell=await evaluate(`(()=>{const h=document.querySelector('.app-sidebar header');const active=[...document.querySelectorAll('nav.app-nav .nav-item')].filter(x=>x.getAttribute('aria-current')==='page').map(x=>x.textContent.trim());const icon=document.querySelector('#themeToggle .theme-icon-sun');return {creator:h?h.textContent.includes('Created by Keshav Maheshwari'):false,badge:h?h.querySelector('.offline-badge')?.textContent||'':'',icon:!!icon,active:active,groups:[...document.querySelectorAll('nav.app-nav .nav-section-label')].map(x=>x.textContent.trim())};})()`);
      assert.equal(shell.creator,true,file+' shares creator line');
      assert(shell.badge.includes(badge),file+' shows its page boundary badge');
      assert.equal(shell.icon,true,file+' shares theme icons');
      assert.deepEqual(shell.active,[active],file+' active menu label');
      assert.deepEqual(shell.groups,['Start here','Learn','Try','Labs','Practise'],file+' shares locked menu groups');
    }
    console.log('PASS Phase 2 Start here, locked menu, shared shell, seed warning and diagnostic');

    // Phase 3: reshaped tools, tabs, progress and recovery drills.
    await send('Page.navigate',{url:pathToFileURL(path.join(root,'index.html')).href+'#home'});
    for(let i=0;i<120;i++){if(await evaluate(`document.readyState==='complete' && document.body.dataset.view==='derive'`))break;await pause(50);}
    const p3=await evaluate(`(async()=>{
      const out={};
      document.querySelector('[data-tab="derive"]').click();
      out.pathClosed=document.getElementById('pathOptionsDetails').open===false;
      out.presetGroups=[...document.querySelectorAll('.preset-group-title')].map(x=>x.textContent.trim());
      out.evmNetworks=[...document.getElementById('evmNetwork').options].map(o=>o.textContent.trim());
      out.evmButtons=document.querySelectorAll('.btn-preset[data-preset="eth"]').length;
      out.evmOldButtons=document.querySelectorAll('.btn-preset[data-preset="polygon"],.btn-preset[data-preset="bsc"],.btn-preset[data-preset="avalanche"]').length;
      const phrase='abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
      const mn=document.getElementById('mnemonic');mn.value=phrase;mn.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('[data-preset="solana"]').click();
      for(let i=0;i<160;i++){if(document.getElementById('success').style.display==='block'&&document.getElementById('loading').style.display==='none')break;await new Promise(r=>setTimeout(r,25));}
      out.solAddress=document.getElementById('address').textContent.trim();
      out.preview=document.getElementById('presetPreviewValue').textContent.trim();
      out.solHex=document.getElementById('solanaSecret64').textContent.trim();
      out.solBase58=document.getElementById('solanaSecretBase58').textContent.trim();
      out.solBase58Expected=base58Encode(ethers.utils.arrayify(out.solHex));
      out.solWrap=getComputedStyle(document.getElementById('solanaExtraWrap')).display;
      document.getElementById('comparePathsBtn').click();
      for(let i=0;i<120;i++){if(document.getElementById('cmpAddrSolLedger').textContent!=='—')break;await new Promise(r=>setTimeout(r,25));}
      out.compare={mm0:document.getElementById('cmpAddrMm0').textContent.trim(),mm1:document.getElementById('cmpAddrMm1').textContent.trim(),ll0:document.getElementById('cmpAddrLl0').textContent.trim(),ll1:document.getElementById('cmpAddrLl1').textContent.trim(),phantom:document.getElementById('cmpAddrSolPhantom').textContent.trim(),ledger:document.getElementById('cmpAddrSolLedger').textContent.trim()};
      const root=ethers.utils.HDNode.fromMnemonic(phrase);
      out.expectMm0=new ethers.Wallet(root.derivePath("m/44'/60'/0'/0/0").privateKey).address;
      out.expectMm1=new ethers.Wallet(root.derivePath("m/44'/60'/0'/0/1").privateKey).address;
      out.expectLl1=new ethers.Wallet(root.derivePath("m/44'/60'/1'/0/0").privateKey).address;
      out.expectLedgerSol=(await formatAddress(phrase,"m/44'/501'/0'",44,501,'','',null)).address;
      document.querySelector('[data-tab="vanity"]').click();
      out.vanityTitle=document.querySelector('[data-content="vanity"] .card-title').textContent.replace(/\\s+/g,' ').trim();
      out.diffRows=document.querySelectorAll('.difficulty-chart .difficulty-row').length;
      const vp=document.getElementById('vanityPattern');vp.value='0xa';vp.dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('vanityStart').click();
      for(let i=0;i<160;i++){if(document.getElementById('vanityResult').style.display==='block'||document.getElementById('vanityError').textContent)break;await new Promise(r=>setTimeout(r,30));}
      out.vanityKeyHiddenBefore=document.getElementById('vanityPrivateKeyWrap').style.display==='none' && document.getElementById('vanityPrivateKey').textContent==='—';
      out.revealBtnBefore=document.getElementById('vanityRevealBtn').textContent;
      document.getElementById('vanityRevealBtn').click();
      out.revealBtnShown=document.getElementById('vanityRevealBtn').textContent;
      out.vanityKeyShown=document.getElementById('vanityPrivateKeyWrap').style.display!=='none' && /^0x[0-9a-f]{64}$/i.test(document.getElementById('vanityPrivateKey').textContent);
      document.getElementById('vanityRevealBtn').click();
      out.vanityKeyHiddenAfter=document.getElementById('vanityPrivateKeyWrap').style.display==='none';
      document.querySelector('[data-tab="brain"]').click();
      out.brainClosed=document.getElementById('brainMoreOptions').open===false;
      out.brainSamples=document.querySelectorAll('[data-brain-sample]').length;
      document.querySelector('[data-brain-sample]').click();
      out.brainSampleValue=document.getElementById('brainPass').value;
      out.brainComputeVisible=document.getElementById('brainCompute').offsetParent!==null;
      return out;
    })()`);
    assert.equal(p3.pathClosed,true,'Step 3 path options are closed by default');
    assert.deepEqual(p3.presetGroups,['Bitcoin','EVM','Solana','Others'],'preset groups follow the review order');
    assert.deepEqual(p3.evmNetworks,['Ethereum','Polygon','BSC','Avalanche C-Chain','Arbitrum','Optimism'],'EVM network list is inside one EVM group');
    assert.equal(p3.evmButtons,1,'one EVM preset button');assert.equal(p3.evmOldButtons,0,'old duplicate EVM preset buttons removed');
    assert.equal(p3.preview,p3.solAddress,'derived address appears beside the selected preset');
    assert.equal(p3.solWrap,'block','Solana secret panel shows');
    assert(p3.solBase58.length>60 && p3.solBase58===p3.solBase58Expected,'Solana secret key is shown in Base58');
    assert.equal(p3.compare.mm0,p3.expectMm0);assert.equal(p3.compare.ll0,p3.compare.mm0,'MetaMask and Ledger Live match for account 0');
    assert.equal(p3.compare.mm1,p3.expectMm1);assert.equal(p3.compare.ll1,p3.expectLl1);assert.notEqual(p3.compare.mm1,p3.compare.ll1,'MetaMask and Ledger Live account 1 paths differ');
    assert.equal(p3.compare.phantom,p3.solAddress,'Phantom/Solflare comparison matches the Solana preset');
    assert.equal(p3.compare.ledger,p3.expectLedgerSol,"Ledger Solana comparison derives m/44/501/0");
    assert.equal(p3.vanityTitle,'Vanity address search EVM · fully offline');
    assert.equal(p3.diffRows,4,'difficulty chart shows each extra character step');
    assert.equal(p3.vanityKeyHiddenBefore,true,'vanity private key hidden until revealed');
    assert.equal(p3.revealBtnBefore,'Reveal private key');assert.equal(p3.revealBtnShown,'Hide private key');assert.equal(p3.vanityKeyShown,true);assert.equal(p3.vanityKeyHiddenAfter,true,'vanity private key hides again');
    assert.equal(p3.brainClosed,true,'Brain Wallet more options closed by default');
    assert.equal(p3.brainSamples,3,'Brain Wallet offers three sample phrases');
    assert.equal(p3.brainSampleValue,'correct horse battery staple','Brain Wallet sample fills the phrase box');
    assert.equal(p3.brainComputeVisible,true,'Brain Wallet action button is visible first');

    // Learn tabs, recovery tabs and drills on the main page.
    const learnP3=await evaluate(`(()=>{
      const out={};
      document.querySelector('[data-tab="learn"]').click();
      out.learnTabs=[...document.querySelectorAll('.learn-tab[data-learn-section]')].map(x=>x.textContent.trim());
      out.walkVisible=!document.getElementById('learnWalkthroughCard').hidden;
      out.checksHidden=document.getElementById('recoveryDetective').hidden;
      out.visibleSteps=[...document.querySelectorAll('.learn-content')].filter(c=>c.style.display!=='none').length;
      out.backNext=!!document.getElementById('learnPrev')&&!!document.getElementById('learnNext');
      document.querySelector('.learn-tab[data-learn-section="checks"]').click();
      out.checksShown=!document.getElementById('verifyCard').hidden&&!document.getElementById('recoveryDetective').hidden&&document.getElementById('learnWalkthroughCard').hidden;
      document.querySelector('.learn-tab[data-learn-section="reference"]').click();
      out.referenceShown=!document.querySelector('[data-learn-group="reference"]').hidden;
      document.querySelector('.learn-tab[data-learn-section="tools"]').click();
      out.toolsShown=!document.getElementById('wordlistExplorerHost').closest('.card').hidden&&!document.getElementById('treeBuildBtn').closest('.card').hidden;
      document.querySelector('.learn-tab[data-learn-section="walkthrough"]').click();
      out.walkBack=!document.getElementById('learnWalkthroughCard').hidden;
      // Guide order
      document.querySelector('[data-tab="guide"]').click();
      const cards=[...document.querySelectorAll('[data-content="guide"] .card')];
      out.guideTableFirst=cards.findIndex(c=>c.querySelector('.guide-table'))<cards.findIndex(c=>c.id==='addressDecoder');
      // Recovery tabs and drills
      document.querySelector('[data-tab="experiments"]').click();
      out.recoveryTabs=[...document.querySelectorAll('[data-recovery-section]')].map(x=>x.textContent.trim());
      out.missingShown=!document.querySelector('[data-recovery-panel="missing"]').hidden&&document.querySelector('[data-recovery-panel="empty"]').hidden;
      document.querySelector('[data-recovery-section="empty"]').click();
      out.emptyShown=!document.getElementById('restoreGuide').hidden&&!document.getElementById('recoveryDrills').hidden&&document.querySelector('[data-recovery-panel="missing"]').hidden;
      document.querySelector('[data-recovery-section="puzzle"]').click();
      out.puzzleShown=!document.getElementById('pathPuzzleCard').hidden;
      document.querySelector('[data-recovery-section="empty"]').click();
      const beforeStorage=JSON.stringify(Object.entries(localStorage));
      document.getElementById('drillSetup1').value='a';document.getElementById('drillSetup2').value='b';document.getElementById('drillRecovery1').value='b';document.getElementById('drillRecovery2').value='a';
      document.getElementById('recoveryDrillForm').querySelector('button[type=submit]').click();
      out.drill=document.getElementById('recoveryDrillOut').textContent;
      out.drillNoStore=beforeStorage===JSON.stringify(Object.entries(localStorage));
      return out;
    })()`);
    assert.deepEqual(learnP3.learnTabs,['Walkthrough','Check yourself','Reference','Tools and glossary'],'How it works has its own section tabs');
    assert.equal(learnP3.walkVisible,true);assert.equal(learnP3.checksHidden,true,'extra cards hidden from the walkthrough');assert.equal(learnP3.visibleSteps,1,'one walkthrough step per screen');assert.equal(learnP3.backNext,true);
    assert.equal(learnP3.checksShown,true);assert.equal(learnP3.referenceShown,true);assert.equal(learnP3.toolsShown,true);assert.equal(learnP3.walkBack,true);
    assert.equal(learnP3.guideTableFirst,true,'chain table comes before the address checker');
    assert.deepEqual(learnP3.recoveryTabs,['Missing word','Wrong path','Empty wallet','Path puzzle'],'Recovery has four tabs');
    assert.equal(learnP3.missingShown,true);assert.equal(learnP3.emptyShown,true);assert.equal(learnP3.puzzleShown,true);
    assert(learnP3.drill.includes('Setup score: 2 / 2')&&learnP3.drill.includes('Recovery score: 2 / 2'),'recovery drills score setup and recovery separately');
    assert.equal(learnP3.drillNoStore,true,'recovery drills store nothing');

    // Wallet course progress stores lesson IDs only and has a clear button.
    const courseP3=await evaluate(`(()=>{
      const out={};
      document.querySelector('[data-tab="course"]').click();
      document.getElementById('courseProgressClear').click();
      out.cleared=localStorage.getItem('keysense-course-progress-v1')===null;
      out.startText=document.getElementById('courseProgressText').textContent;
      document.querySelector('.course-row').click();
      const form=document.querySelector('.lesson-check');
      const inputs=[...form.querySelectorAll('input[type=radio]')];
      const answer=KEYSENSE_COURSE[0].answer;
      const wrong=(answer+1)%inputs.length;
      inputs[wrong].click();form.querySelector('button[type=submit]').click();
      out.wrongStore=localStorage.getItem('keysense-course-progress-v1');
      inputs[answer].click();form.querySelector('button[type=submit]').click();
      out.saved=localStorage.getItem('keysense-course-progress-v1');
      out.progressNote=document.getElementById('lessonProgressNote').textContent;
      out.tryLabel=document.querySelector('.lesson-practice').textContent;
      document.querySelector('.course-back').click();
      out.oneText=document.getElementById('courseProgressText').textContent;
      out.rowDone=document.querySelector('.course-row').classList.contains('is-complete') && document.querySelector('.course-row .course-arrow').textContent==='✓';
      document.getElementById('courseProgressClear').click();
      out.afterClear=localStorage.getItem('keysense-course-progress-v1');
      out.zeroText=document.getElementById('courseProgressText').textContent;
      out.tickGone=!document.querySelector('.course-row').classList.contains('is-complete');
      return out;
    })()`);
    assert.equal(courseP3.cleared,true,'clear button removes course progress');
    assert.equal(courseP3.startText,'0 of 20 lessons ticked');
    assert.equal(courseP3.wrongStore,null,'wrong answer does not store progress');
    assert.equal(courseP3.saved,JSON.stringify(['wallets']),'saved progress holds lesson IDs only');
    assert(courseP3.progressNote.includes('Completed'));assert(courseP3.tryLabel.startsWith('Try it: '),'lesson has a Try it button');
    assert.equal(courseP3.oneText,'1 of 20 lessons ticked');assert.equal(courseP3.rowDone,true);
    assert.equal(courseP3.afterClear,null);assert.equal(courseP3.zeroText,'0 of 20 lessons ticked');assert.equal(courseP3.tickGone,true);
    console.log('PASS Phase 3 main page: presets, Solana Base58, path compare, tabs, drills and progress');

    // Lab tabs and interactions: Address and Signing Lab, Transaction Lab, Simulators.
    await send('Page.navigate',{url:pathToFileURL(path.join(root,'labs','wallet-lab.html')).href});
    for(let i=0;i<120;i++){if(await evaluate(`document.readyState==='complete' && !!document.querySelector('.lab-tab')`))break;await pause(50);}
    const walletP3=await evaluate(`(()=>{
      const out={};
      out.tabs=[...document.querySelectorAll('[data-lab-tab][data-lab-group="wallet"]')].map(x=>x.textContent.trim());
      out.defaultFormats=!document.getElementById('addressFormatLab').hidden&&document.getElementById('offlineSigner').hidden;
      out.firstButton=document.querySelector('#addressFormatLab .actions button').id;
      document.getElementById('walletTabSigner').click();
      out.signerShown=!document.getElementById('offlineSigner').hidden&&document.getElementById('addressFormatLab').hidden;
      out.signerFirst=document.querySelector('#offlineSigner .actions button').id;
      out.hash=location.hash;
      return out;
    })()`);
    assert.deepEqual(walletP3.tabs,['Address formats','Offline signer'],'Address and Signing Lab has two tabs');
    assert.equal(walletP3.defaultFormats,true);assert.equal(walletP3.firstButton,'walletSampleBtn','Load sample is first on Address formats');
    assert.equal(walletP3.signerShown,true);assert.equal(walletP3.signerFirst,'signSampleBtn','Load sample is first on Offline signer');
    assert.equal(walletP3.hash,'#offlineSigner','Offline signer tab updates the hash');
    await send('Page.navigate',{url:pathToFileURL(path.join(root,'labs','wallet-lab.html')).href+'#offlineSigner'});
    for(let i=0;i<120;i++){if(await evaluate(`document.readyState==='complete' && !!document.querySelector('.lab-tab')`))break;await pause(50);}
    assert.equal(await evaluate(`document.getElementById('walletTabSigner').classList.contains('active') && !document.getElementById('offlineSigner').hidden`),true,'#offlineSigner opens the signer tab');

    await send('Page.navigate',{url:pathToFileURL(path.join(root,'labs','transactions.html')).href});
    for(let i=0;i<120;i++){if(await evaluate(`document.readyState==='complete' && !!document.querySelector('.lab-tab')`))break;await pause(50);}
    const txP3=await evaluate(`(()=>{
      const out={};
      out.steps=[...document.querySelectorAll('.tx-step-bar strong')].map(x=>x.textContent.trim());
      out.tabs=[...document.querySelectorAll('[data-lab-tab][data-lab-group="txchain"]')].map(x=>x.textContent.trim());
      out.defaultBtc=!document.querySelector('[data-lab-panel="btc"]').hidden&&document.querySelector('[data-lab-panel="evm"]').hidden&&document.querySelector('[data-lab-panel="sol"]').hidden;
      out.mainnetDisabled=[...document.querySelectorAll('option[data-mainnet]')].every(o=>o.disabled);
      document.getElementById('txShowMainnet').click();
      out.mainnetEnabled=[...document.querySelectorAll('option[data-mainnet]')].every(o=>!o.disabled);
      document.querySelector('[data-lab-group="txchain"][data-lab-tab="evm"]').click();
      out.evmShown=!document.querySelector('[data-lab-panel="evm"]').hidden && document.querySelector('.lab-panel-note').textContent.includes('later phase');
      document.querySelector('[data-lab-group="txchain"][data-lab-tab="sol"]').click();
      out.solShown=!document.querySelector('[data-lab-panel="sol"]').hidden;
      out.flow=document.querySelector('.tx-flow-diagram').textContent;
      return out;
    })()`);
    assert.deepEqual(txP3.steps,['Build','Sign','Review','Send'],'Transaction Lab shows the step bar');
    assert.deepEqual(txP3.tabs,['Bitcoin','EVM','Solana'],'Transaction Lab has chain tabs');
    assert.equal(txP3.defaultBtc,true,'Bitcoin tab is first');assert.equal(txP3.mainnetDisabled,true,'mainnet options disabled by default');assert.equal(txP3.mainnetEnabled,true,'mainnet options can be shown');
    assert.equal(txP3.evmShown,true);assert.equal(txP3.solShown,true);
    assert(txP3.flow.includes('Address and Signing Lab')&&txP3.flow.includes('Build request'),'round-trip flow diagram is present');

    await send('Page.navigate',{url:pathToFileURL(path.join(root,'labs','simulators.html')).href});
    for(let i=0;i<120;i++){if(await evaluate(`document.readyState==='complete' && document.getElementById('dexSwapHost').children.length>0`))break;await pause(50);}
    const simP3=await evaluate(`(async()=>{
      const out={};
      out.tabs=[...document.querySelectorAll('[data-lab-tab][data-lab-group="sim"]')].map(x=>x.textContent.trim());
      out.feeExplainer=document.getElementById('utxoFeeExplainer').textContent;
      out.defaultSend=!document.querySelector('[data-lab-panel="send"]').hidden&&document.querySelector('[data-lab-panel="dex"]').hidden;
      document.querySelector('[data-lab-group="sim"][data-lab-tab="dex"]').click();
      out.dexShown=!document.querySelector('[data-lab-panel="dex"]').hidden;
      const dex=document.getElementById('dexSwapHost');
      out.mathsClosed=dex.querySelector('.dex-maths') && dex.querySelector('.dex-maths').open===false;
      out.primary=[...dex.querySelectorAll('.output-label')].map(x=>x.textContent.trim()).filter(t=>/^(You pay|You get|Minimum received)/.test(t));
      const btn=(root,re)=>[...root.querySelectorAll('button')].find(b=>re.test(b.textContent.trim()));
      btn(dex,/^Approve /).click();await new Promise(r=>setTimeout(r,20));
      btn(dex,/^Submit swap/).click();await new Promise(r=>setTimeout(r,20));
      btn(dex,/^Mine next block/).click();await new Promise(r=>setTimeout(r,20));
      out.dexConfirmed=/Swap confirmed/.test(dex.textContent);
      btn(dex,/^Reset$/).click();
      document.querySelector('[data-lab-group="sim"][data-lab-tab="atomic"]').click();
      out.atomicShown=!document.querySelector('[data-lab-panel="atomic"]').hidden;
      const atomic=document.getElementById('atomicSwapHost');
      btn(atomic,/^Start$/).click();await new Promise(r=>setTimeout(r,20));
      for(let i=0;i<4;i++){const n=btn(atomic,/^Next Step$/);if(n&&!n.disabled)n.click();await new Promise(r=>setTimeout(r,20));}
      out.atomicComplete=/Swap complete/.test(atomic.textContent);
      btn(atomic,/^Reset$/).click();await new Promise(r=>setTimeout(r,20));
      btn(atomic,/Alice stalls after both locks/).click();await new Promise(r=>setTimeout(r,20));
      btn(atomic,/^Start$/).click();await new Promise(r=>setTimeout(r,20));
      for(let i=0;i<6;i++){const n=btn(atomic,/^Next Step$/);if(n&&!n.disabled)n.click();await new Promise(r=>setTimeout(r,20));}
      out.atomicRefund=/Both sides refunded|Swap stopped|refunded/i.test(atomic.textContent);
      out.csp=window.__cspViolations.slice();
      return out;
    })()`);
    assert.deepEqual(simP3.tabs,['Send and replace fee','Atomic swap','DEX swap'],'Simulators has three tabs');
    assert(simP3.feeExplainer.includes('Inputs')&&simP3.feeExplainer.includes('Change back to you')&&simP3.feeExplainer.includes('Fee = total inputs'),'UTXO and fee explainer appears before the sweep simulator');
    assert.equal(simP3.defaultSend,true);assert.equal(simP3.dexShown,true);assert.equal(simP3.mathsClosed,true,'DEX maths is hidden behind Show the maths');
    assert(simP3.primary.some(t=>t.startsWith('You pay'))&&simP3.primary.some(t=>t.startsWith('You get'))&&simP3.primary.some(t=>t.startsWith('Minimum received')),'DEX starts with three summary numbers');
    assert.equal(simP3.dexConfirmed,true,'DEX swap confirms inside its tab');
    assert.equal(simP3.atomicShown,true);assert.equal(simP3.atomicComplete,true,'atomic swap completes inside its tab');assert.equal(simP3.atomicRefund,true,'atomic refund scenario runs inside its tab');
    assert.deepEqual(simP3.csp,[],'Simulators tabs stay CSP clean');
    console.log('PASS Phase 3 lab tabs and interactions, including atomic swap and DEX scenarios');

    // Unified menu across the main page and all three lab pages.
    const expectedGroups=['Start here','Learn','Try','Labs','Practise'];
    const expectedItems=['Guided path','About and verification','Wallet course','Chain reference','Seed to address','How it works','Wallet looks empty?','Address and Signing Lab','Vanity Lab','Brain Wallet Lab','Offline signer','Transaction Lab','Simulators','Recovery','Scam drills'];
    async function navSnapshot(url){
      await send('Page.navigate',{url});
      for(let i=0;i<120;i++){if(await evaluate(`document.readyState==='complete' && !!document.querySelector('nav.app-nav .nav-menu')`))break;await pause(50);}
      return await evaluate(`(()=>{const nav=document.querySelector('nav.app-nav');const items=[...nav.querySelectorAll('.nav-item')];return {groups:[...nav.querySelectorAll('.nav-section-label')].map(x=>x.textContent.trim()),items:items.map(x=>x.textContent.trim()),active:items.filter(x=>x.getAttribute('aria-current')==='page'||x.classList.contains('active')).map(x=>x.textContent.trim()),csp:window.__cspViolations.slice()};})()`);
    }
    for(const [name,active,url] of [
      ['index.html','Guided path',pathToFileURL(path.join(root,'index.html')).href],
      ['labs/wallet-lab.html','Address and Signing Lab',pathToFileURL(path.join(root,'labs','wallet-lab.html')).href],
      ['labs/transactions.html','Transaction Lab',pathToFileURL(path.join(root,'labs','transactions.html')).href],
      ['labs/simulators.html','Simulators',pathToFileURL(path.join(root,'labs','simulators.html')).href]
    ]){
      const snap=await navSnapshot(url);
      assert.deepEqual(snap.groups,expectedGroups,name+' unified menu groups');
      assert.deepEqual(snap.items,expectedItems,name+' unified menu items');
      assert.deepEqual(snap.active,[active],name+' active menu item');
      assert.deepEqual(snap.csp,[],name+' menu CSP clean');
    }
    console.log('PASS unified menu on main page and all three lab pages');

    // A lab page link opens an in-page tab, and tab clicks keep the hash in step.
    await send('Page.navigate',{url:pathToFileURL(path.join(root,'labs','wallet-lab.html')).href});
    for(let i=0;i<120;i++){if(await evaluate(`document.readyState==='complete' && !!document.querySelector('a.nav-item[data-nav="vanity"]')`))break;await pause(50);}
    await evaluate(`document.querySelector('a.nav-item[data-nav="vanity"]').click()`);
    for(let i=0;i<120;i++){if(await evaluate(`location.hash==='#vanity' && document.body.dataset.view==='vanity' && document.querySelector('.tab[data-tab="vanity"]').classList.contains('active')`))break;await pause(50);}
    const deepLink=await evaluate(`(()=>{const nav=document.querySelector('nav.app-nav');return {hash:location.hash,view:document.body.dataset.view,panel:document.getElementById('panel-vanity').classList.contains('active'),active:[...nav.querySelectorAll('.nav-item')].filter(x=>x.getAttribute('aria-current')==='page'||x.classList.contains('active')).map(x=>x.textContent.trim()),csp:window.__cspViolations.slice()};})()`);
    assert.equal(deepLink.hash,'#vanity','lab page link opens Vanity Lab hash');
    assert.equal(deepLink.view,'vanity','lab page link opens Vanity Lab view');
    assert.equal(deepLink.panel,true,'Vanity Lab panel visible');
    assert.deepEqual(deepLink.active,['Vanity Lab'],'Vanity Lab menu item current after deep link');
    assert.deepEqual(deepLink.csp,[],'deep link CSP clean');
    await evaluate(`document.querySelector('.tab[data-nav="brain"]').click()`);
    await pause(100);
    const brainHash=await evaluate(`({hash:location.hash,view:document.body.dataset.view,active:[...document.querySelectorAll('nav.app-nav .nav-item')].filter(x=>x.getAttribute('aria-current')==='page'||x.classList.contains('active')).map(x=>x.textContent.trim())})`);
    assert.equal(brainHash.hash,'#brain','Brain Wallet Lab updates hash');
    assert.equal(brainHash.view,'brain','Brain Wallet Lab view opens');
    assert.deepEqual(brainHash.active,['Brain Wallet Lab'],'Brain Wallet Lab menu item current');
    console.log('PASS unified menu deep links and active states');

    // Mobile menu and shared theme on a lab page.
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
    await send('Page.navigate',{url:pathToFileURL(path.join(root,'labs','wallet-lab.html')).href});
    for(let i=0;i<120;i++){if(await evaluate(`document.readyState==='complete' && !!document.getElementById('mobileNavToggle')`))break;await pause(50);}
    const mobile=await evaluate(`(()=>{
      const toggle=document.getElementById('mobileNavToggle');
      const menu=document.getElementById('sectionNavigation');
      const nav=document.querySelector('nav.app-nav');
      const before=getComputedStyle(menu).display;
      toggle.click();
      const opened={expanded:toggle.getAttribute('aria-expanded'),display:getComputedStyle(menu).display,open:menu.getAttribute('data-open')};
      nav.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      const closed={expanded:toggle.getAttribute('aria-expanded'),display:getComputedStyle(menu).display};
      const current=document.getElementById('mobileNavCurrent').textContent;
      const category=document.getElementById('mobileNavCategory').textContent;
      const themeBefore=document.documentElement.getAttribute('data-theme');
      document.getElementById('themeToggle').click();
      const themeAfter=document.documentElement.getAttribute('data-theme');
      const stored=localStorage.getItem('hd-tool-theme');
      document.getElementById('themeToggle').click();
      return {before,opened,closed,current,category,toggleDisplay:getComputedStyle(toggle).display,themeBefore,themeAfter,stored,restored:document.documentElement.getAttribute('data-theme')===themeBefore,fit:document.documentElement.scrollWidth<=innerWidth+1,csp:window.__cspViolations.slice()};
    })()`);
    assert.equal(mobile.before,'none','lab mobile menu starts closed');
    assert.equal(mobile.opened.expanded,'true','lab mobile menu opens');
    assert.notEqual(mobile.opened.display,'none','lab mobile menu visible when open');
    assert.equal(mobile.opened.open,'true','lab mobile menu data-open');
    assert.equal(mobile.closed.expanded,'false','lab mobile Escape closes menu');
    assert.equal(mobile.closed.display,'none','lab mobile menu hidden after Escape');
    assert.equal(mobile.toggleDisplay,'flex','lab mobile menu toggle visible');
    assert.equal(mobile.current,'Address and Signing Lab','lab mobile current label');
    assert.equal(mobile.category,'Labs','lab mobile current group');
    assert.notEqual(mobile.themeAfter,mobile.themeBefore,'lab theme toggle changes theme');
    assert.equal(mobile.stored,mobile.themeAfter,'lab theme toggle stores preference');
    assert.equal(mobile.restored,true,'lab theme toggle restores');
    assert.equal(mobile.fit,true,'lab page fits mobile width');
    assert.deepEqual(mobile.csp,[],'lab mobile menu CSP clean');
    await send('Emulation.clearDeviceMetricsOverride');
    console.log('PASS lab mobile menu, current label and shared theme');

    // Guard against literal [object Object] in any rendered view.
    async function checkNoObjectObject(name){
      const bad=await evaluate(`(()=>{let text=document.body.innerText||'';for(const n of document.querySelectorAll('svg text'))text+=' '+n.textContent;const i=text.indexOf('[object Object]');return i===-1?'':text.slice(Math.max(0,i-120),i+120);})()`);
      assert.equal(bad,'',name+' renders no [object Object]');
    }
    await send('Page.navigate',{url:pathToFileURL(path.join(root,'index.html')).href});
    for(let i=0;i<120;i++){if(await evaluate(`document.readyState==='complete' && !!document.querySelector('nav.app-nav .nav-menu')`))break;await pause(50);}
    const guardViews=[];
    for(const [tab,label] of [['start','Start here'],['about','About'],['derive','Seed to address'],['learn','How it works'],['empty','Wallet looks empty?'],['scams','Scam drills'],['experiments','Recovery'],['course','Wallet course'],['guide','Chain reference'],['vanity','Vanity Lab'],['brain','Brain Wallet Lab']]){
      await evaluate(`document.querySelector('[data-tab="${tab}"]').click()`);
      if(tab==='learn')for(let i=0;i<160;i++){if(await evaluate(`document.getElementById('learnChainGrid').textContent.trim().length>0`))break;await pause(30);}
      await checkNoObjectObject(label);guardViews.push(label);
      if(tab==='learn'){
        for(let step=1;step<=6;step++){
          await evaluate(`document.querySelector('.learn-step[data-step="${step}"]').click()`);
          await checkNoObjectObject('How it works step '+step);guardViews.push('How it works step '+step);
        }
      }
    }
    await evaluate(`document.querySelector('[data-tab="course"]').click();document.querySelector('.course-row').click();`);
    for(let i=0;i<20;i++){
      await checkNoObjectObject('Wallet course lesson '+(i+1));guardViews.push('Wallet course lesson '+(i+1));
      if(i<19)await evaluate(`document.querySelector('.lesson-navigation .btn-primary').click()`);
    }
    for(const [file,label] of [['labs/wallet-lab.html','Address and Signing Lab'],['labs/transactions.html','Transaction Lab'],['labs/simulators.html','Simulators']]){
      await send('Page.navigate',{url:pathToFileURL(path.join(root,file)).href});
      for(let i=0;i<120;i++){if(await evaluate(`document.readyState==='complete' && !!document.querySelector('nav.app-nav .nav-menu')`))break;await pause(50);}
      await checkNoObjectObject(label);guardViews.push(label);
    }
    assert(guardViews.length>=40,'object guard covered every main view, Learn step, course lesson and lab');
    console.log('PASS rendered views contain no [object Object] ('+guardViews.length+' views, steps and lessons)');

    const selfTest=pathToFileURL(path.join(root,'test/self-test.html')).href;
    await send('Page.navigate',{url:selfTest});
    let summary='';
    for(let i=0;i<200;i++){
     summary=await evaluate(`document.getElementById('summary')?.textContent || ''`);
     if(/passed|failed|harness error/.test(summary))break;
     await pause(100);
    }
    assert.match(summary,/0 failed/,'browser vector suite: '+summary);
    console.log('PASS Chrome vector suite and Learn page at desktop/mobile widths');
    assert.deepEqual(errors,[],mode+' uncaught errors after healthy checks');
   }
   if(healthy)assert.deepEqual(await evaluate('window.__cspViolations'),[],mode+' CSP violations');
   console.log('PASS Chrome '+mode+': Generate, vanity, mixed entropy, replay, no uncaught errors');
   ws.close();await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`);
  }
 }finally{chrome.kill();await stopped;fs.rmSync(profile,{recursive:true,force:true});await new Promise(r=>server.close(r));fs.rmSync(release,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
