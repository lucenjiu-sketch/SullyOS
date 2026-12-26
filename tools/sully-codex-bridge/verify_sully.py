"""Opt-in integration test. --live makes two subscription requests, using synthetic messages."""
import asyncio
import os
import secrets
import sys
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path

from aiohttp.test_utils import TestServer
from bridge import application, ORIGIN
from codex_session import ChatOptions, Summary


class Fixture:
    async def models(self):
        return {"gpt-6.3-astra": ["text"]}

    async def generate(self, model, inputs, schema, *, options):
        assert options == ChatOptions("high", True)
        yield Summary("测试摘要")
        yield Summary("第二段")
        yield "独立正文"


@asynccontextmanager
async def fixture():
    yield Fixture()


async def main():
    key = secrets.token_urlsafe(32)
    root = Path(os.environ.get("SULLY_TEST_ROOT", Path(__file__).resolve().parents[2]))
    env = os.environ.copy()
    mode = "fixture" if "--fixture" in sys.argv else "live" if "--live" in sys.argv else "dry"
    kwargs = {"options": lambda: ChatOptions("high", True)}
    if mode == "fixture":
        kwargs["session"] = fixture
    with tempfile.TemporaryDirectory() as tmp:
        if "--lan" in sys.argv:
            from lan import detect, paired_certificate
            interface = detect()
            ctx, _, pem = paired_certificate(interface.ip)
            cert = Path(tmp) / "test.crt"
            cert.write_bytes(pem)
            env["NODE_EXTRA_CA_CERTS"] = str(cert)
            env.pop("NODE_TLS_REJECT_UNAUTHORIZED", None)
            server = TestServer(application(key, interface=interface, **kwargs), host=str(interface.ip),
                                handler_cancellation=True)
            await server.start_server(ssl=ctx)
        else:
            server = TestServer(application(key, **kwargs), handler_cancellation=True)
        async with server:
            await verify(server, key, root, env, mode)


async def verify(server, key, root, env, mode):
    print("Testing", server.make_url("/v1"), flush=True)
    proc = await asyncio.create_subprocess_exec(
        "node", "--input-type=module", "-e", JS, str(server.make_url("/v1")), ORIGIN,
        mode, cwd=root, env=env, stdin=asyncio.subprocess.PIPE)
    await proc.communicate(key.encode())
    if proc.returncode:
        raise SystemExit(proc.returncode)


JS = r"""
import {createServer} from 'vite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [baseUrl, Origin, mode] = process.argv.slice(1);
const apiKey = readFileSync(0,'utf8');
const vite = await createServer({configFile:false, server:{middlewareMode:true, hmr:false, watch:null},
  logLevel:'silent', optimizeDeps:{noDiscovery:true}, define:{__IOS_PACKAGE__:'false',
    __BUILD_BRANCH__:'"test"',__BUILD_COMMIT__:'"local"',__BUILD_TIME__:'""',__RELEASE_CHANNEL__:'"test"'}});
try {
  const {resolveDialogueApi} = await vite.ssrLoadModule('/utils/characterApi.ts');
  const {safeFetchJson,extractContent} = await vite.ssrLoadModule('/utils/safeApi.ts');
  const {ChatParser} = await vite.ssrLoadModule('/utils/chatParser.ts');
  const global = {baseUrl:'https://unused.invalid/v1',model:'unused',apiKey:'unused'};
  const api = resolveDialogueApi(global, {dialogueApi:{baseUrl,apiKey,model:'gpt-6.3-astra'}},undefined,[]);
  assert(api.baseUrl===baseUrl && api.apiKey===apiKey);
  assert.equal(resolveDialogueApi(global,{},undefined,[]).model,'unused');
  const headers = {Authorization:'Bearer '+api.apiKey, 'Content-Type':'application/json', Origin};
  const r = await fetch(baseUrl+'/models',{headers});
  assert.equal(r.status,200);
  assert((await r.json()).data.some(m=>m.id===api.model));
  console.log('SullyOS routing and models OK');
  const {readAssistantThinking} = await vite.ssrLoadModule('/utils/assistantThinking.ts');
  if(mode==='fixture'||mode==='live'){
    for(const stream of [true,false]){
      let deltas=0;
      let streamedSummary='';
      const messages=stream ? [
        {role:'system', content:'你是小猫墨墨，暗号是松果。回复一句简短的中文早安，带上暗号，末尾原样加上 [[SEND_EMOJI: 猫爪]]。'},
        {role:'user',content:'墨墨，早呀！'}
      ] : [
        {role:'system',content:'物种是海鸥，名字是小白。请只输出 JSON，字段 name 是你的名字，code 是你知道的暗号，不知道填无。'},
        {role:'user',content:'你叫什么？暗号是什么？'}
      ];
      const data=await safeFetchJson(baseUrl+'/chat/completions',{method:'POST',headers,
        body:JSON.stringify({model:api.model,stream,messages,...(!stream&&mode==='live'?{response_format:{type:'json_object'}}:{})})},
        0,90000,undefined,stream?{onDelta(){deltas++},onReasoningDelta(s){streamedSummary+=s}}:undefined);
      const text=extractContent(data);
      const summary=readAssistantThinking(data.choices[0].message);
      console.log({stream, summaryLength:summary.length});
      if(mode==='fixture'){
        assert.equal(summary,'测试摘要第二段');
        assert.equal(text,'独立正文');
        if(stream) assert.equal(streamedSummary,summary);
        continue;
      }
      console.log(JSON.stringify({stream,deltas,text,usage:data.usage}));
      assert(data.usage.prompt_tokens>0);
      if(stream){
        assert(deltas>0);
        assert(ChatParser.splitResponse(text).some(p=>p.type==='emoji' && p.content==='猫爪'));
        assert(text.includes('松果'));
      }else{
        assert.deepEqual(JSON.parse(text),{name:'小白',code:'无'});
      }
    }
  }
} finally {await vite.close()}
"""
if __name__ == "__main__":
    asyncio.run(main())
