import { homedir } from 'node:os';
import { join } from 'node:path';
import { api } from './api.mjs';
import { loadConfig } from './config.mjs';

const { port, dir, ...config } = loadConfig();
const service = api({ ...config, dir: dir || join(homedir(), '.idp-studio', 'jobs') });
service.listen(port, '127.0.0.1', () => console.log('IDP API listening on http://127.0.0.1:' + port));
