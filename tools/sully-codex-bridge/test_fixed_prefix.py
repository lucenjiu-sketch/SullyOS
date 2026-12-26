"""Standalone synthetic experiment. --live-persistent creates one saved Codex thread.
Never accepts phone input. No import or invocation from the running bridge.
"""
import asyncio
import json
import sys
import unittest

from codex_session import connect

MODEL = "gpt-6.3-astra"
JOURNAL = "\n".join(f"Day {i}: We visited garden {i % 7} and counted {i % 17} birds."
                    for i in range(160))
SETUP = ("Synthetic cache test. The following garden journal is fixed background. "
         "Answer this setup only with OK.\n" + JOURNAL)


RULE = "Read this fictional game state. Return just the code from Current memory. When absent, return the code from user history, or NONE if no code exists. No explanation.\n"


def cases():
    def prompt(memory, history=(), reminder=""):
        rows = [*history, {"role": "user", "content": "Which code?"},
                {"role": "system", "content": "Current memory: " + memory + reminder}]
        return RULE + json.dumps(rows, separators=(",", ":"))
    history = ({"role": "user", "content": "Our code was LIME26."},
               {"role": "assistant", "content": "LIME26"})
    return [
        ("initial", prompt("MINT47", history), "MINT47"),
        ("replacement", prompt("PEAR12", history), "PEAR12"),
        ("delete", prompt("absent"), "NONE"),
        ("reroll", prompt("absent", history, ". Generate a fresh answer."), "LIME26"),
        ("summary", prompt("ROSE63"), "ROSE63"),
    ]


async def prepare(rpc):
    result = await rpc.call("thread/start", model=MODEL, modelProvider="openai",
                            ephemeral=False, environments=[], useSearchMcp=False,
                            config={"features.shell_tool": False, "web_search": "disabled",
                                    "project_doc_max_bytes": 0},
                            developerInstructions="No tool use. Reply with only the requested word or code.",
                            approvalPolicy="untrusted", sandbox="read-only",
                            baseInstructions="This is a synthetic garden game. Use the current memory code "
                            "if present, otherwise use the user code in the supplied history. "
                            "If both are absent reply NONE. Do not guess.")
    if (result.get("instructionSources")
            or result["thread"].get("ephemeral") is not False
            or result["sandbox"]["type"] != "readOnly"
            or result["model"] != MODEL or result["modelProvider"] != "openai"):
        raise RuntimeError("Source isolation or model mismatch")
    tid = result["thread"]["id"]
    data = await rpc.call("turn/start", threadId=tid, input=[dict(type="text", text=SETUP)], summary="none")
    turn = data["turn"]["id"]
    usage = None
    while True:
        event = await rpc.read()
        p = event.get("params", {})
        if p.get("threadId") != tid or p.get("turnId", turn) != turn:
            continue
        if event.get("method") == "thread/tokenUsage/updated":
            usage = p["tokenUsage"]["last"]
        if event.get("method") == "turn/completed" and p["turn"]["id"] == turn:
            if p["turn"]["status"] != "completed" or not usage:
                raise RuntimeError("Source turn incomplete")
            return tid, turn, usage


async def sample(rpc, tid, turn, prompt, stream):
    await rpc.send("thread/sample", dict(threadId=tid, expectedTurnId=turn, prompt=prompt,
                                         stream=stream, disableMcp=True))
    request = rpc.seq
    chunks = []
    while True:
        msg = await rpc.read()
        if msg.get("method") == "thread/sample/textDelta" and msg["params"]["requestId"] == request:
            chunks.append(msg["params"]["delta"])
        if msg.get("id") == request:
            if "error" in msg:
                raise RuntimeError("Sample rejected", msg["error"].get("code"))
            result = msg["result"]
            if result["sourceTurnId"] != turn:
                raise RuntimeError("Source changed")
            return result, chunks


async def live():
    async with connect() as rpc:
        tid, turn, setup = await prepare(rpc)
        totals = [0, 0, 0]
        def report(name, data):
            values = [data.get(k) for k in ("inputTokens", "cachedInputTokens", "outputTokens")]
            print(name, "input/cached/output", *values, flush=True)
            if any(type(v) is not int or v < 0 for v in values) or values[1] > values[0]:
                raise RuntimeError("Invalid usage")
            for i, v in enumerate(values):
                totals[i] += v
        report("setup", setup)
        for i, (name, prompt, expected) in enumerate(cases()):
            stream = i % 2 == 1
            data, chunks = await sample(rpc, tid, turn, prompt, stream)
            report(name, data)
            text = data.get("text") or ""
            match = text.strip() == expected
            streamed = not stream or (bool(chunks) and "".join(chunks) == text)
            print("answer", match, "stream", streamed if stream else "off", flush=True)
            if not streamed:
                raise RuntimeError("Stream mismatch")
            if not match:
                raise RuntimeError("Unexpected synthetic answer")
        print("including setup", *totals)


async def baseline():
    for name, prompt, expected in cases():
        async with connect() as rpc:
            text = ""
            usage = {}
            inputs = [dict(type="text", text=JOURNAL + "\n" + prompt)]
            async for item in rpc.generate(MODEL, inputs):
                if isinstance(item, str):
                    text += item
                elif isinstance(item, dict):
                    usage = item
            print(name, usage.get("prompt_tokens"),
                  usage.get("prompt_tokens_details", {}).get("cached_tokens"),
                  usage.get("completion_tokens"), text.strip() == expected, flush=True)


class PrefixTests(unittest.TestCase):
    def test_no_stale_code(self):
        for name, prompt, expected in cases():
            for code in ("MINT47", "PEAR12", "ROSE63"):
                self.assertNotIn(code, SETUP)
                self.assertEqual(code in prompt, expected == code)
            if name == "delete":
                self.assertNotIn("LIME26", prompt)


if __name__ == "__main__":
    if sys.argv[1:] == ["--live-persistent"]:
        asyncio.run(asyncio.wait_for(live(), 150))
    elif sys.argv[1:] == ["--live-baseline"]:
        asyncio.run(asyncio.wait_for(baseline(), 150))
    else:
        unittest.main()
