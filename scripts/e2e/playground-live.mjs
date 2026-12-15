// Opt-in only. A fresh Chrome profile sends the bundled fictional PDF to two providers.
import { launchBrowser } from './cdp.mjs';
import { startServer } from './server.mjs';
import { click, text, batches } from './helpers.mjs';
import { loadEnv } from './real.mjs';

const { OPENAI_API_KEY:openai, ANTHROPIC_API_KEY:anthropic } = await loadEnv();
if (!openai || !anthropic) throw new Error('Both provider keys are required in .env');
const server = await startServer('dist');
let b, phase='startup';
try {
  b = await launchBrowser();
  const settings = JSON.stringify({ provider:'openai', keys:{openai,anthropic}, models:{}, maxPages:10 });
  await b.send('Page.addScriptToEvaluateOnNewDocument',{source:
    `if(location.origin===${JSON.stringify(new URL(server.url).origin)}) localStorage.setItem('idp-studio.settings.v1',${JSON.stringify(settings)});`});
  await b.navigate(server.url+'#/playground');
  await text(b,'Developer Playground');
  phase='sample';
  await click(b,'Try sample with answers');
  await text(b,'15 reference checks');
  await click(b,'Fields');
  await click(b,'Edit invoice example');
  await b.wait('!!document.querySelector(".pg-original select")','sample preview');
  await b.eval(`const select=document.querySelector(".pg-original select");select.value="invoice_no";select.dispatchEvent(new Event("change",{bubbles:true}))`);
  await fieldByBox();
  await click(b,'Compare');
  phase='comparison';
  await click(b,'Run both models');
  await b.wait('document.querySelectorAll(".pg-score").length===2','both providers',300000);
  const scores = await b.eval('[...document.querySelectorAll(".pg-trials .pg-example")].map(e=>e.innerText)');
  if ([openai,anthropic].some(k=>JSON.stringify(scores).includes(k))) throw new Error();
  console.log(scores);
  if (scores.length!==2 || scores.some(s=>!s.includes('15/15') || !s.includes('Transactions 1\n'))) process.exitCode=1;
  phase='inspector';
  await b.eval(`[...document.querySelectorAll('[role=tab]')].find(t=>t.textContent.startsWith('API')).click()`);
  await text(b,'Raw AI output');
  const exposed=await b.eval(`Object.values(JSON.parse(localStorage.getItem('idp-studio.settings.v1')).keys).some(k=>document.querySelector('main').textContent.includes(k))`);
  if (exposed || (await batches(b)).length) throw new Error();
  console.log('No credentials in displayed data or persisted batches.');
} catch {
  console.error('Playground check failed during',phase);
  process.exitCode=1;
} finally {
  await b?.close();
  await server.close();
}
async function fieldByBox() {
  await b.eval(`const input=document.querySelector('input[aria-label="Box coordinates"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,"201,815,230,944");input.dispatchEvent(new Event('input',{bubbles:true}))`);
  await click(b,'Apply box');
  await b.wait('!!document.querySelector(".pg-box")','field location');
}
