// Exercise the downloadable SDKs against an isolated, loopback-only API with a fake model.
import { fixture } from './sdk-host.mjs';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, copyFile, rm } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';

const token=randomUUID();
const cwd=await mkdtemp(join(tmpdir(),'idp-sdks-'));
const server=fixture(join(cwd,'jobs'),token);
async function run(command,args){
  const {stdout}=await promisify(execFile)(command,args,{cwd,timeout:120000,
    env:{...process.env,TEST_TOKEN:token,TEST_PORT:String(server.address().port)}});
  return stdout.trim();
}
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  for(const name of ['idp.py','Idp.java','Idp.cs','Idp.php.txt']) await copyFile('public/sdk/'+name,join(cwd,name));
  await copyFile('src/ui/demo/INV-1048.pdf',join(cwd,'sample.pdf'));
  await writeFile(join(cwd,'smoke.py'),`from idp import Idp
import os
api=Idp(os.environ['TEST_TOKEN'],int(os.environ['TEST_PORT']))
api.health()
api.capabilities()
job=api.submit('sample.pdf','python',provider='auto',retries=1)
assert api.submit('sample.pdf','python',provider='auto',retries=1)==job
assert api.wait(job['job_id'])['status']=='done'
assert len(api.preview_erp(job['job_id'])['drafts'])==1
assert api.jobs()['total']==1
print('Python OK')`);
  assert.equal(await run('python3',['smoke.py']),'Python OK');
  await writeFile(join(cwd,'smoke.php'),`<?php
require 'Idp.php.txt';
$api=new Idp(getenv('TEST_TOKEN'),(int)getenv('TEST_PORT'));
$api->health(); $api->capabilities();
$id=$api->submit('sample.pdf','php',['provider'=>'auto','layout'=>(object)[]])['job_id'];
if ($api->wait($id)['status']!=='done' || count($api->previewErp($id)['drafts'])!==1) exit(1);
echo 'PHP OK';`);
  assert.equal(await run('php',['smoke.php']),'PHP OK');
  await writeFile(join(cwd,'Smoke.java'),`import java.nio.file.Path;
import java.time.Duration;
import java.util.*;
import java.util.regex.Pattern;
class Smoke {
  public static void main(String[] args) throws Exception {
    var api=new Idp(System.getenv("TEST_TOKEN"),Integer.parseInt(System.getenv("TEST_PORT")));
    api.health(); api.capabilities(); api.jobs(0);
    var reply=api.submit(Path.of("sample.pdf"),"java",Map.of("provider","auto"));
    var id=Pattern.compile("[0-9a-f-]{36}").matcher(reply);
    if(!id.find() || !api.await(id.group(), Duration.ofSeconds(10)).contains("done") ||
        !api.previewErp(id.group()).contains("preview_id")) throw new Exception("Unexpected result");
    System.out.println("Java OK");
  }
}`);
  await run('javac',['Idp.java','Smoke.java']);
  assert.equal(await run('java',['Smoke']),'Java OK');
  console.log('Python, PHP and Java passed');
  if(!process.argv.includes('--host-only')){
    await writeFile(join(cwd,'Program.cs'),`using System;
using var api=new Idp(Environment.GetEnvironmentVariable("TEST_TOKEN")!);
await api.Health(); await api.Capabilities(); await api.Jobs();
var id=(await api.Submit("sample.pdf","dotnet",new() { ["provider"]="auto" })).GetProperty("job_id").GetString()!;
var result=await api.Wait(id,TimeSpan.FromSeconds(10));
if(result.GetProperty("status").GetString()!="done" || (await api.PreviewErp(id)).GetProperty("drafts").GetArrayLength()!=1)
  throw new Exception("Unexpected result");
Console.WriteLine("C# OK");`);
    await writeFile(join(cwd,'Smoke.csproj'),'<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net8.0</TargetFramework></PropertyGroup></Project>');
    const id=await run('docker',['run','--rm','-d','--network','none','-e','TEST_TOKEN','-v',
      resolve('scripts/sdk-host.mjs')+':/app/scripts/sdk-host.mjs:ro','idp-studio-verify','node','scripts/sdk-host.mjs','--container-test']);
    try {
      const output=await run('docker',['run','--rm','--network','container:'+id,'-e','TEST_TOKEN','-e','DOTNET_CLI_TELEMETRY_OPTOUT=1',
        '-v',cwd+':/work','-w','/work','mcr.microsoft.com/dotnet/sdk:8.0','dotnet','run','--project','Smoke.csproj']);
      assert.ok(output.endsWith('C# OK'));
      console.log('C# passed on isolated Docker loopback');
    } finally {await run('docker',['stop',id]);}
  }
} finally {
  server.close();
  await rm(cwd,{recursive:true,force:true});
}
