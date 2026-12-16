import { homedir } from 'node:os';
import { join } from 'node:path';
import { api } from './api.mjs';
import { loadConfig } from './config.mjs';

const container=process.argv.includes('--container');
const { port, dir, ...config } = container ? loadConfig(process.env,'/run/secrets/idp_env') : loadConfig();
// The standalone service has no live ERP destination, even when the host does.
if (container) {
  config.erp={};
  config.webhook.container=true;
}
const host=container?'0.0.0.0':'127.0.0.1';
const service = api({ ...config, dir: dir || join(homedir(), '.idp-studio', 'jobs') });
service.listen(port, host, () => console.log('IDP API listening on port ' + port));
