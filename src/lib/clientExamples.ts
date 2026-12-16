import type { LocalOptions } from './localApi';
import type { ProviderId } from './types';

export type Language = 'REST' | 'cURL' | 'Python' | 'JavaScript';

const inputs = new Map([
  ['application/pdf','invoice.pdf'], ['image/png','invoice.png'],
  ['image/jpeg','invoice.jpg'], ['image/webp','invoice.webp'],
]);

// Only validated identifiers enter executable code. Templates and filenames travel as files.
export function clientExamples(provider:ProviderId, model:string, targeted:boolean, mime='application/pdf', manual=false, policy?:LocalOptions & {port:number}): Record<Language,string> {
  const filename = inputs.get(mime);
  if (!filename) throw new Error('Unsupported file type');
  if (![provider,model].every(v=>/^[a-zA-Z0-9][a-zA-Z0-9._:/@+-]{0,199}$/.test(v))) throw new Error('Invalid identifier');
  const port=policy?.port??8787;
  if (!Number.isInteger(port) || port<1 || port>65535 || (policy &&
      (![0,1,2].includes(policy.retries) || (policy.budget && (!/^\d+(\.\d+)?$/.test(policy.budget) || !(Number(policy.budget)>0)))))) throw new Error('Invalid policy');
  const automatic=policy?.selection==='auto';
  const route=automatic?'auto':provider;
  const controls=policy ? [['retries',String(policy.retries)],...(policy.budget?[['budget_usd',policy.budget]]:[])] : [];
  const base='http://127.0.0.1:'+port+'/v1';
  const mode=targeted?'targeted':'auto';
  const attachments = [...(targeted ? ['profile'] : []), ...(manual ? ['layout'] : [])];
  const rest = `POST ${base}/extract
Authorization: Bearer <IDP_API_KEY>
X-Provider: ${route}${automatic?'':'\nX-Model: '+model}
Content-Type: multipart/form-data; boundary=idp

--idp
Content-Disposition: form-data; name="mode"

${mode}${controls.map(([key,v])=>`
--idp
Content-Disposition: form-data; name="${key}"

${v}`).join('')}${attachments.map(key=>`
--idp
Content-Disposition: form-data; name="${key}"

<contents of ${key}.json>`).join('')}
--idp
Content-Disposition: form-data; name="file"; filename="${filename}"
Content-Type: ${mime}

<file bytes>
--idp--

HTTP/1.1 202 Accepted
{"job_id":"<id>"}

GET ${base}/jobs/<id>
Authorization: Bearer <IDP_API_KEY>`;
  const curl = `#!/bin/sh
set -eu
: "\${IDP_API_KEY:?Set IDP_API_KEY}"
base='${base}'
request() {
  printf 'Authorization: Bearer %s\\n' "$IDP_API_KEY" | curl -fsS --max-time 45 -H @- "$@"
}
job=$(request -H 'X-Provider: ${route}'${automatic?'':` -H 'X-Model: ${model}'`} \\
  -F 'file=@${filename};type=${mime}' -F 'mode=${mode}' ${controls.map(([key,v])=>`-F '${key}=${v}' `).join('')}${attachments.map(key=>`-F '${key}=<${key}.json' `).join('')}"$base/extract" | jq -er .job_id)
for attempt in $(seq 1 300); do
  body=$(request "$base/jobs/$job")
  case $(printf '%s' "$body" | jq -er .status) in
    done) printf '%s\\n' "$body"; exit 0 ;;
    queued|running) sleep 1 ;;
    *) echo "Job failed: $job" >&2; exit 1 ;;
  esac
done
echo "Timeout: $job" >&2
exit 1`;
  const python = `import http.client, json, os, time, uuid
from pathlib import Path

auth = {"Authorization": "Bearer " + os.environ["IDP_API_KEY"]}
boundary = uuid.uuid4().hex
def part(name, content, suffix=""):
    label = f'--{boundary}\\r\\nContent-Disposition: form-data; name="{name}"{suffix}\\r\\n\\r\\n'
    return label.encode() + content + b"\\r\\n"

def request(method, path, body=None, headers=None):
    conn = http.client.HTTPConnection("127.0.0.1", ${port}, timeout=45)
    try:
        conn.request(method, "/v1/" + path, body, {**auth, **(headers or {})})
        response = conn.getresponse()
        if response.status not in (200, 202):
            raise RuntimeError(response.status)
        return json.load(response)
    finally:
        conn.close()

body = part("mode", b"${mode}")
${controls.map(([key,v])=>`body += part("${key}", b"${v}")\n`).join('')}${attachments.map(key=>`body += part("${key}", Path("${key}.json").read_bytes())\n`).join('')}body += part("file", Path("${filename}").read_bytes(),
             '; filename="${filename}"\\r\\nContent-Type: ${mime}')
body += f"--{boundary}--\\r\\n".encode()
job = request("POST", "extract", body, {
    "Content-Type": "multipart/form-data; boundary=" + boundary,
    "X-Provider": "${route}"${automatic?'':`, "X-Model": "${model}"`}
})["job_id"]
for _ in range(300):
    result = request("GET", "jobs/" + job)
    if result["status"] == "done":
        print(json.dumps(result))
        break
    if result["status"] not in ("queued", "running"):
        raise RuntimeError("Job failed " + job)
    time.sleep(1)
else:
    raise TimeoutError(job)`;
  const js = `import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const key = process.env.IDP_API_KEY;
if (!key) throw new Error('Set IDP_API_KEY');
async function request(path, body) {
  const headers = { Authorization: 'Bearer ' + key };
  if (body) Object.assign(headers, { 'X-Provider': '${route}'${automatic?'':`, 'X-Model': '${model}'`} });
  const response = await fetch('${base}/' + path, {
    method: body ? 'POST' : 'GET', headers, body,
    redirect: 'error', signal: AbortSignal.timeout(45000)
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}
const body = new FormData();
body.set('file', new Blob([await readFile('${filename}')], { type: '${mime}' }), '${filename}');
body.set('mode', '${mode}');
${controls.map(([key,v])=>`body.set('${key}', '${v}');\n`).join('')}${attachments.map(key=>`body.set('${key}', await readFile('${key}.json', 'utf8'));\n`).join('')}const { job_id } = await request('extract', body);
for (let i = 0; i < 300; i++) {
  const result = await request('jobs/' + job_id);
  if (result.status === 'done') {
    console.log(JSON.stringify(result));
    break;
  }
  if (!['queued', 'running'].includes(result.status)) throw new Error('Job failed ' + job_id);
  if (i === 299) throw new Error('Timeout ' + job_id);
  await sleep(1000);
}`;
  return {REST:rest,cURL:curl,Python:python,JavaScript:js};
}

// Job identifiers are runtime inputs. Never copy a live job ID into a reusable script.
export function readExamples(endpoint:'health'|'capabilities'|'jobs',port:number):Record<Language,string> {
  if(!Number.isInteger(port)||port<1||port>65535||!['health','capabilities','jobs'].includes(endpoint)) throw new Error('Invalid endpoint');
  const url=`http://127.0.0.1:${port}/v1/${endpoint}`;
  const auth=endpoint!=='health',job=endpoint==='jobs';
  const uuid='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  return {
    REST:`GET ${url}${job?'/{id}':''}${auth?'\nAuthorization: Bearer <IDP_API_KEY>':''}`,
    cURL:`#!/bin/sh
set -eu
${job?`printf '%s' "$IDP_JOB_ID" | grep -Eq '${uuid}' || exit 1
`:''}${auth?`printf 'Authorization: Bearer %s\\n' "$IDP_API_KEY" | `:''}curl -fsS --max-time 45 ${auth?'-H @- ':''}"${url}${job?'/$IDP_JOB_ID':''}"`,
    Python:`import http.client, json, os, re
${job?`job = os.environ['IDP_JOB_ID']
if not re.fullmatch(r'${uuid}', job):
    raise ValueError('Invalid IDP_JOB_ID')
`:''}conn = http.client.HTTPConnection('127.0.0.1', ${port}, timeout=45)
try:
    conn.request('GET', '/v1/${endpoint}${job?"/' + job":"'"}${auth?", headers={'Authorization': 'Bearer ' + os.environ['IDP_API_KEY']}":""})
    response = conn.getresponse()
    if response.status != 200:
        raise RuntimeError(response.status)
    print(json.dumps(json.load(response)))
finally:
    conn.close()`,
    JavaScript:`${job?`const job = process.env.IDP_JOB_ID;
if (!/${uuid}/.test(job)) throw new Error('Invalid IDP_JOB_ID');
`:''}${auth?"if (!process.env.IDP_API_KEY) throw new Error('Set IDP_API_KEY');\n":''}const response = await fetch('${url}${job?"/' + job":"'"}, {
  ${auth?"headers: {Authorization: 'Bearer ' + process.env.IDP_API_KEY},\n  ":''}redirect: 'error', signal: AbortSignal.timeout(45000)
});
if (!response.ok) throw new Error('HTTP ' + response.status);
console.log(JSON.stringify(await response.json()));`,
  };
}
