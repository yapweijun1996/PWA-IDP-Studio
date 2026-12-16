// Local SDK test fixture. Uses an isolated store and never reads application settings.
import { api } from '../server/api.mjs';
import { extract } from '../server/runner.mjs';
import { fakeStream } from '../server/.build/engine.mjs';
import { invoice } from './e2e/mocks.mjs';

export function fixture(dir,token){
  return api({dir,token,settings:{provider:'openai',keys:{openai:'mock'},models:{},maxPages:5},
    run:input=>extract({...input,streamFn:fakeStream([JSON.stringify(invoice())])})});
}
if(process.argv.includes('--container-test')) fixture('/tmp/store',process.env.TEST_TOKEN).listen(8788,'127.0.0.1');
