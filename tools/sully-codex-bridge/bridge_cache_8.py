"""Eight synthetic turns in ephemeral threads. Only --live consumes subscription usage."""
import argparse
import asyncio, time, secrets
from unittest.mock import AsyncMock
from codex_session import connect
from bridge import adapt
MODEL='gpt-6.3-astra'
def row(role, content):
    return dict(role=role,content=content)
def usr(s): return row('user',s)
def sysmsg(s): return row('system',s)
def answer(s): return row('assistant',s)
def state(i): return sysmsg('It is now round '+str(i)+'. Respond to the latest question with just one word or code.')
background = sysmsg("Synthetic garden game. When asked for the garden passcode reply with the most recent passcode given by the user. If you have never been told a passcode, reply NONE. Return only the answer, no punctuation. Journal:\n"+'\n'.join(f'Day {i}: we counted {i%19} birds in garden {i%7}.' for i in range(250)))
alpha='MINT'+secrets.token_hex(3).upper()
beta='LEAF'+secrets.token_hex(3).upper()
one=[usr('Our garden passcode is '+alpha+'. What is the garden passcode?')]
two=[usr('What is the garden passcode?')]
three=[usr('We changed the garden passcode to '+beta+'. What is the garden passcode?')]
first=[background,*one,state(1)]
second=[background,*one,answer(alpha),*two,state(2)]
deleted=[background,usr('What is the garden passcode? If you have never been told, say NONE.'),state(4)]
async def run():
    count=0
    async def test(session, name, rows, expected, reuse=None):
        nonlocal count
        count+=1
        assert count<=8
        started=time.monotonic()
        tid=reuse or await session.start(MODEL)
        method=session.start
        session.start=AsyncMock(return_value=tid)
        text=''
        usage={}
        try:
            async for item in session.generate(MODEL,*adapt(dict(messages=rows,model=MODEL))):
                if isinstance(item,str): text+=item
                if isinstance(item,dict): usage=item
        finally:
            session.start=method
        result={alpha:'alpha',beta:'beta','NONE':'none'}.get(text.strip().upper(),'other')
        print(count,name,usage.get('prompt_tokens'),usage.get('prompt_tokens_details',{}).get('cached_tokens'),usage.get('completion_tokens'),result,expected==text.strip().upper(),round(time.monotonic()-started,2),flush=True)
        return tid
    async with connect() as a:
        await test(a,'fresh-A',first,alpha)
    async with connect() as b:
        await test(b,'fresh-B-identical',first,alpha)
        tid=await test(b,'B-new-identical',first,alpha)
        await test(b,'B-new-next-full',second,alpha)
        await test(b,'B-reuse-3-next-delta',two+[state(2)],alpha,tid)
        await test(b,'B-reuse-3-update-delta',three+[state(3)],beta,tid)
        await test(b,'B-reuse-3-deleted-full',deleted,'NONE',tid)
        await test(b,'B-new-deleted-full',deleted,'NONE')
if __name__=='__main__':
    parser = argparse.ArgumentParser(description="临时线程缓存对照实验，默认不请求模型。")
    parser.add_argument("--live", action="store_true", help="使用订阅额度生成 8 次虚构回复")
    if parser.parse_args().live:
        asyncio.run(asyncio.wait_for(run(), 240))
    else:
        parser.print_help()
