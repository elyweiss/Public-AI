// planche de contrôle : node scripts/stills.mjs sortie t1 t2 ...
import {openBrowser,selectComposition,renderStill} from '@remotion/renderer';import {bundle} from '@remotion/bundler';import fs from 'fs';
const [out,...ts]=process.argv.slice(2);const exe=fs.readdirSync('/opt/pw-browsers/').includes('x')?null:process.env.CHROME;
const serveUrl=await bundle({entryPoint:'src/index.ts'});const o={serveUrl,browserExecutable:exe,chromiumOptions:{gl:'swangle'},chromeMode:'headless-shell',timeoutInMilliseconds:100000};
const b=await openBrowser('chrome',{browserExecutable:exe,chromiumOptions:{gl:'swangle'},chromeMode:'headless-shell'});
const c=await selectComposition({...o,id:'Demo',puppeteerInstance:b});fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
let i=0;const run=async()=>{while(i<ts.length){const k=i++;await renderStill({...o,composition:c,frame:Math.min(c.durationInFrames-1,Math.round(+ts[k]*30)),output:`${out}/${String(k).padStart(3,'0')}.jpeg`,imageFormat:'jpeg',puppeteerInstance:b,scale:+(process.env.SC??0.4)})}};
await Promise.all([run(),run(),run(),run()]);await b.close({silent:true});
