"""
worker.py: runs one bot for one match, speaking JSON lines with the engine.

    python3 worker.py bot.py <clock seconds>     play a match (started by src/python-bot.js)
    python3 worker.py bot.py --check             validate and load only

Engine to worker: {"move": id, "player": 0, "seed": n, "state": {...}}, or an answer {"re": n, "ok": ...}
Worker to engine: {"ready": class}, {"done": id, "clock", "action" | "error" | "timeout"}, or a question {"ask": n, "op": ...}
"""

import json
import os
import random
import select
import signal
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import pokemoncup  # noqa: E402
from sandbox import BotValidationError, TimedBot, load_bot_class, validate_bot_source  # noqa: E402

LOAD_LIMIT_S = 5


class Channel:
    """Line-based JSON over raw file descriptors. Reads and writes are never split by the move timer."""

    def __init__(self, fd_in, fd_out):
        self.fd_in, self.fd_out, self.buffer, self.asked = fd_in, fd_out, b"", 0

    def send(self, message):
        data = json.dumps(message).encode() + b"\n"
        old = signal.pthread_sigmask(signal.SIG_BLOCK, {signal.SIGALRM})
        try:
            while data:
                data = data[os.write(self.fd_out, data):]
        finally:
            signal.pthread_sigmask(signal.SIG_SETMASK, old)

    def receive(self):
        while True:
            line, newline, rest = self.buffer.partition(b"\n")
            if newline:
                self.buffer = rest
                return json.loads(line)
            select.select([self.fd_in], [], [])
            old = signal.pthread_sigmask(signal.SIG_BLOCK, {signal.SIGALRM})
            try:
                chunk = os.read(self.fd_in, 1 << 16)
                if not chunk:
                    os._exit(0)  # the engine has gone away
                self.buffer += chunk
            finally:
                signal.pthread_sigmask(signal.SIG_SETMASK, old)

    def ask(self, op, **fields):
        self.asked += 1
        number = self.asked
        self.send({"ask": number, "op": op, **fields})
        while True:
            answer = self.receive()
            if answer.get("re") == number:  # skip answers abandoned by an earlier timeout
                if "error" in answer:
                    raise ValueError(answer["error"])
                return answer["ok"]


def load(path):
    with open(path, encoding="utf-8") as f:
        code = f.read()
    name = validate_bot_source(code, os.path.splitext(os.path.basename(path))[0])

    def too_slow(_signum, _frame):
        raise BotValidationError(f"bot file took more than {LOAD_LIMIT_S}s to load")

    signal.signal(signal.SIGALRM, too_slow)
    signal.setitimer(signal.ITIMER_REAL, LOAD_LIMIT_S, 0.05)
    try:
        return name, load_bot_class(code, name)
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)


def main():
    path, option = sys.argv[1], sys.argv[2]
    # Keep the protocol on private descriptors, so a bot's print() can't corrupt it.
    channel = Channel(os.dup(0), os.dup(1))
    os.dup2(os.open(os.devnull, os.O_RDONLY), 0)
    os.dup2(2, 1)
    pokemoncup._call = channel.ask

    def ask_model(kind, **fields):
        # Waiting for a model doesn't use the bot's time.
        left, _ = signal.setitimer(signal.ITIMER_REAL, 0)
        try:
            return channel.ask("model", kind=kind, **fields)
        finally:
            if left:
                signal.setitimer(signal.ITIMER_REAL, left, 0.05)

    pokemoncup._ask_model = ask_model
    random.seed(0)
    try:
        name, cls = load(path)
        bot = TimedBot(cls, 25.0 if option == "--check" else float(option))
    except (BotValidationError, OSError, UnicodeDecodeError, TypeError, ValueError) as e:
        channel.send({"invalid": str(e)})
        return
    channel.send({"ready": name})
    if option == "--check":
        return
    while True:
        message = channel.receive()
        if "move" not in message:
            continue
        random.seed(message["seed"])
        before = bot.timeouts
        reply = {"done": message["move"]}
        try:
            pokemoncup._current = pokemoncup.BattleState(message["state"])
            reply["action"] = bot.move(message["player"], pokemoncup._current)
        except RuntimeError as e:
            reply["error"], reply["timeout"] = str(e), bot.timeouts > before
        sys.stdout.flush()
        reply["clock"] = bot.clock
        channel.send(reply)


main()
