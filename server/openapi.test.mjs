import { test } from 'node:test';
import assert from 'node:assert/strict';
import SwaggerParser from '@apidevtools/swagger-parser';
import { fileURLToPath } from 'node:url';

test('the local API reference covers authenticated jobs, a public health check and guarded ERP delivery', async () => {
  const spec=await SwaggerParser.validate(fileURLToPath(new URL('../public/api-docs/openapi.json',import.meta.url)));
  assert.deepEqual(spec.security,[{bearerAuth:[]}]);
  assert.deepEqual(spec.paths['/health'].get.security,[]);
  for(const server of spec.servers) assert.match(server.url,/^http:\/\/127\.0\.0\.1:878[78]\/v1$/);
  const operations=Object.values(spec.paths).flatMap(path=>Object.values(path).filter(op=>op.operationId));
  assert.equal(operations.length,10);
  for(const op of operations.filter(op=>op.operationId!=='health')){
    assert.equal(op.security,undefined);
    assert.ok(op.responses[401]);
  }
  const upload=spec.paths['/extract'].post.requestBody.content['multipart/form-data'].schema;
  assert.deepEqual(upload.required,['file']);
  assert.deepEqual(upload.properties.mode.enum,['auto','targeted','ocr']);
  const write=spec.paths['/jobs/{id}/erp'].post;
  assert.ok(write.parameters.some(p=>p.name==='If-Match' && p.required));
  assert.ok(write.responses[412]);
});
