"""Synthetic cache experiment only. --live uses five subscription replies, no phone data."""
import asyncio
import json
import sys
import unittest
from unittest.mock import AsyncMock

from bridge import adapt, connect, UsageStats

MODEL = "gpt-6.3-astra"


def fixture():
    journal = "\n".join(f"Day {i}: We visited garden {i % 7} and counted {i % 17} birds."
                        for i in range(150))
    system = dict(role="system", content=(
        "You are Pip. Return only the current garden color, one lowercase English word. "
        "Use the latest memory. If absent, use the latest user color or say unknown. "
        "World book: garden log.\n" + journal))
    history = [dict(role="user", content="Garden color is red."),
               dict(role="assistant", content="red")]
    question = dict(role="user", content="What color?")
    def tail(value):
        return dict(role="system", content="Current memory: " + value)
    initial = [system, *history, question, tail("blue")]
    follow = [dict(role="assistant", content="blue"), question, tail("blue")]
    return [
        ("first", initial, "blue"),
        ("follow", initial + follow, "blue"),
        ("replacement", [system, *history, question, tail("green")], "green"),
        ("delete", [system, question, tail("absent")], "unknown"),
        ("reroll", [system, *history, question, tail("absent"),
                    dict(role="system", content="Generate a fresh answer.")], "red"),
    ]


def payload(rows):
    return adapt(dict(model=MODEL, messages=rows, stream=True))


class FixtureTests(unittest.TestCase):
    def test_rebuilt_tail_breaks_append_only_history(self):
        # Sully places the current state after history. On the next request
        # the old state is replaced, not preserved between historical bubbles.
        cases = fixture()
        first, follow = cases[0][1], cases[1][1]
        rebuilt = first[:-1] + follow[len(first):]
        self.assertFalse(rebuilt[:len(first)] == first)
        sent = json.loads(payload(rebuilt)[0][0]["text"])
        self.assertEqual(sent.count(first[-1]), 1)
        self.assertEqual(sent[-1], first[-1])

    def test_history(self):
        cases = fixture()
        for name, rows, _ in cases:
            inputs, _ = payload(rows)
            self.assertEqual(json.loads(inputs[0]["text"]), rows)
        first, follow, replacement, deleted, reroll = [case[1] for case in cases]
        self.assertEqual(first, follow[:len(first)])
        for rows in (replacement, deleted, reroll):
            self.assertNotIn("blue", payload(rows)[0][0]["text"])
        self.assertNotIn("red", payload(deleted)[0][0]["text"])
        self.assertNotIn("green", payload(reroll)[0][0]["text"])


async def live():
    stats = UsageStats()
    cases = fixture()

    async def ask(rpc, case, delta=None):
        name, rows, expected = case
        answer = ""
        usage = {}
        async for item in rpc.generate(MODEL, *payload(delta or rows)):
            if isinstance(item, dict):
                usage = item
            elif isinstance(item, str):
                answer += item
        correct = answer.strip().lower() == expected
        print(name, stats.record(usage), "match", correct)
        if not correct:
            raise AssertionError(name)

    async with connect() as rpc:
        # Controlled append-only case. Never route real requests into this thread.
        tid = await rpc.start(MODEL)
        rpc.start = AsyncMock(return_value=tid)
        await ask(rpc, cases[0])
        initial, follow = cases[0][1], cases[1][1]
        if follow[:len(initial)] != initial or follow[len(initial)] != dict(role="assistant", content="blue"):
            raise AssertionError("unexpected fixture")
        await ask(rpc, cases[1], follow[len(initial)+1:])
    for case in cases[2:]:
        async with connect() as rpc:
            await ask(rpc, case)


if __name__ == "__main__":
    if sys.argv[1:] == ["--live"]:
        asyncio.run(asyncio.wait_for(live(), 150))
    else:
        unittest.main()
