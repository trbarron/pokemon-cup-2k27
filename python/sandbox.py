"""
sandbox.py: validation and guarded loading of submitted bot code.

Adapted from the Camel Up Cup's lambda/sandbox.py. Defense is layered:
  1. AST validation: only allowlisted imports, no exec/eval/open/dunder access.
  2. Guarded execution: restricted builtins, and allowlisted modules are handed
     out as read-only views without their private names or nested modules.
  3. A clock for the whole game (SIGALRM), like a chess clock.

This catches mistakes and casual cheating. It is not a security boundary:
run other people's bots inside a locked-down container.
"""

import ast
import builtins as _builtins
import importlib
import inspect
import random as _random
import signal
import sys
import types

# Same list as Camel Up, minus time and uuid: matches must replay identically.
ALLOWED_IMPORTS = {
    "math", "random", "itertools", "functools", "collections", "heapq",
    "bisect", "statistics", "operator", "copy", "hashlib", "json",
    "dataclasses", "enum", "typing", "string", "array", "decimal", "fractions",
    "base64", "zlib", "struct", "numpy",
    # Game modules bots are documented to use.
    "pokemoncup", "playerinterface",
    "__future__",
}
ALLOWED_SUBMODULES = {"collections.abc", "numpy.linalg", "numpy.random", "numpy.fft"}
MAX_BOT_FILE_BYTES = 512 * 1024  # eight times the Camel Up limit

BANNED_NAMES = {
    "exec", "eval", "compile", "open", "input", "breakpoint", "__import__",
    "globals", "locals", "vars", "memoryview", "exit", "quit", "help", "__builtins__",
}

# Non-dunder attributes that lead from a frame or generator back to real globals.
BANNED_ATTRS = {
    "f_globals", "f_locals", "f_builtins", "f_back", "tb_frame", "gi_frame",
    "cr_frame", "ag_frame", "gi_code", "cr_code", "ag_code",
    # Methods of numpy arrays that write files, or lead to ctypes.
    "tofile", "dump", "ctypes",
}

# Left out of numpy: files, reports about this computer, and the types that can read the clock.
NUMPY_REMOVED = {
    "load", "save", "savez", "savez_compressed", "savetxt", "loadtxt", "genfromtxt", "fromfile", "fromregex", "memmap",
    "get_include", "show_config", "show_runtime", "info", "test", "datetime64", "datetime_as_string", "datetime_data",
}

SAFE_BUILTIN_NAMES = [
    "abs", "all", "any", "bin", "bool", "bytearray", "bytes", "callable",
    "chr", "classmethod", "complex", "dict", "divmod", "enumerate", "filter",
    "float", "format", "frozenset", "hash", "hex",
    "int", "isinstance", "issubclass", "iter", "len", "list", "map",
    "max", "min", "next", "object", "oct", "ord", "pow", "print", "property",
    "range", "repr", "reversed", "round", "set", "slice", "sorted",
    "staticmethod", "str", "sum", "super", "tuple", "type", "zip",
    # Exceptions bots legitimately raise/catch. BaseException / KeyboardInterrupt /
    # GeneratorExit are deliberately omitted so a bot cannot swallow MoveTimeout
    # or bypass `except Exception` in the runner.
    "ArithmeticError", "AssertionError", "AttributeError",
    "Exception", "IndexError", "KeyError",
    "LookupError", "NameError", "NotImplementedError", "OverflowError",
    "RecursionError", "RuntimeError", "StopIteration", "TypeError",
    "ValueError", "ZeroDivisionError",
    "True", "False", "None", "NotImplemented", "Ellipsis",
]


class BotValidationError(Exception):
    """Submitted code failed static validation. str() is the human reason."""


class MoveTimeout(BaseException):
    """A bot exceeded the per-move time limit.

    Inherits from BaseException (not Exception) so `except Exception:` inside a
    bot cannot swallow the alarm.
    """


def _is_dunder_name(name):
    return not isinstance(name, str) or name in BANNED_ATTRS or (name.startswith("__") and name.endswith("__"))


def _guarded_getattr(obj, name, *default):
    if _is_dunder_name(name):
        raise AttributeError(f"dunder attribute access ({name!r}) is not allowed")
    return _builtins.getattr(obj, name, *default)


def _guarded_hasattr(obj, name):
    if _is_dunder_name(name):
        return False
    return _builtins.hasattr(obj, name)


def _guarded_setattr(obj, name, value):
    if _is_dunder_name(name):
        raise AttributeError(f"dunder attribute access ({name!r}) is not allowed")
    return _builtins.setattr(obj, name, value)


class _ReadOnlyModule:
    """Immutable view over a game module so bots can call helpers without
    mutating live engine globals or monkey-patching shared classes."""

    def __init__(self, mod_name, exports):
        object.__setattr__(self, "_mod_name", mod_name)
        object.__setattr__(self, "_exports", dict(exports))

    def __getattr__(self, name):
        exports = object.__getattribute__(self, "_exports")
        if name in exports:
            return exports[name]
        raise AttributeError(
            f"module '{object.__getattribute__(self, '_mod_name')}' has no attribute '{name}'"
        )

    def __setattr__(self, name, value):
        raise AttributeError(
            f"module '{object.__getattribute__(self, '_mod_name')}' is read-only"
        )

    def __delattr__(self, name):
        raise AttributeError(
            f"module '{object.__getattribute__(self, '_mod_name')}' is read-only"
        )


class _SeededRandom(_random.Random):
    """random.Random, except an unseeded instance draws its seed from the
    per-decision generator instead of the operating system."""

    def __init__(self, x=None):
        super().__init__(x)

    def seed(self, a=None, version=2):
        super().seed(_random.getrandbits(64) if a is None else a, version)


def _seeded(make):
    """A numpy random source that takes its seed from the per-decision generator if the bot gives none."""
    def seeded(seed=None, *args, **kwargs):
        return make(_random.getrandbits(64) if seed is None else seed, *args, **kwargs)
    return seeded


def _safe_attrgetter(orig):
    def attrgetter(*attrs):
        for attr in attrs:
            if not isinstance(attr, str) or any(_is_dunder_name(p) for p in attr.split(".")):
                raise AttributeError(f"dunder attribute access ({attr!r}) is not allowed")
        return orig(*attrs)
    return attrgetter


def _safe_methodcaller(orig):
    def methodcaller(name, /, *args, **kwargs):
        if _is_dunder_name(name):
            raise AttributeError(f"dunder attribute access ({name!r}) is not allowed")
        return orig(name, *args, **kwargs)
    return methodcaller


def _public_proxy(mod_name):
    """Read-only view of a stdlib module. Private names and nested modules are
    dropped (after resolving lazy imports), so random._os or hashlib.io can't escape."""
    mod = importlib.import_module(mod_name)
    exports = {}
    for n in list(vars(mod)):
        if n.startswith("_"):
            continue
        v = getattr(mod, n)
        if isinstance(v, types.ModuleType):
            continue
        exports[n] = v
    if mod_name == "random":
        exports.pop("SystemRandom", None)
        exports.pop("main", None)
        exports["Random"] = _SeededRandom
        exports["seed"] = lambda a=None, version=2: _random.seed(_random.getrandbits(64) if a is None else a, version)
    elif mod_name == "operator":
        if "attrgetter" in exports:
            exports["attrgetter"] = _safe_attrgetter(exports["attrgetter"])
        if "methodcaller" in exports:
            exports["methodcaller"] = _safe_methodcaller(exports["methodcaller"])
    elif mod_name == "string":
        exports.pop("Formatter", None)
    elif mod_name == "base64":
        for name in ("main", "test", "encode", "decode"):  # these use files
            exports.pop(name, None)
    elif mod_name == "numpy":
        for name in NUMPY_REMOVED:
            exports.pop(name, None)
        for name in ("linalg", "random", "fft"):
            exports[name] = _public_proxy(f"numpy.{name}")
    elif mod_name in ("numpy.linalg", "numpy.fft"):
        exports.pop("test", None)
    elif mod_name == "numpy.random":
        exports.pop("test", None)
        mod.seed(0)  # worker.py sets the seed again before each decision
        for name in ("default_rng", "SeedSequence", "MT19937", "PCG64", "PCG64DXSM", "Philox", "SFC64"):
            exports[name] = _seeded(exports[name])
        make = mod.RandomState
        exports["RandomState"] = lambda seed=None: make(_random.getrandbits(32) if seed is None else seed)
        exports["seed"] = lambda seed=None: mod.seed(_random.getrandbits(32) if seed is None else seed)
    elif mod_name == "typing":
        exports.pop("evaluate_forward_ref", None)
        exports.pop("get_type_hints", None)
    exports["__all__"] = [n for n in getattr(mod, "__all__", exports) if n in exports]
    if mod_name == "collections":
        exports["abc"] = _public_proxy("collections.abc")
    return _ReadOnlyModule(mod_name, exports)


def _safe_game_proxy():
    import pokemoncup as _p
    return _ReadOnlyModule("pokemoncup", {n: getattr(_p, n) for n in _p.__all__})


def _safe_playerinterface_proxy():
    class _BotPlayerInterface:
        """Base class for Pokémon Cup bots. Subclass this and implement move(self, g)."""

        def move(self, g=None):
            raise NotImplementedError("Subclasses must implement move(self, g)")

    return _ReadOnlyModule("playerinterface", {"PlayerInterface": _BotPlayerInterface})


def validate_bot_source(code, expected_class=None):
    """
    Statically validate submitted bot source. Returns the bot class name.
    Raises BotValidationError with a submitter-friendly reason.
    """
    if len(code.encode("utf-8")) > MAX_BOT_FILE_BYTES:
        raise BotValidationError(f"bot file is too large (max {MAX_BOT_FILE_BYTES // 1024} KB)")
    try:
        tree = ast.parse(code)
    except SyntaxError as e:
        raise BotValidationError(f"Python syntax error on line {e.lineno}: {e.msg}")

    move_classes = []

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root not in ALLOWED_IMPORTS or ("." in alias.name and alias.name not in ALLOWED_SUBMODULES):
                    raise BotValidationError(
                        f"import of '{alias.name}' is not allowed "
                        f"(allowed: {', '.join(sorted(ALLOWED_IMPORTS - {'__future__'}))})"
                    )
        elif isinstance(node, ast.ImportFrom):
            root = (node.module or "").split(".")[0]
            if node.level != 0 or root not in ALLOWED_IMPORTS or (
                    "." in node.module and node.module not in ALLOWED_SUBMODULES):
                raise BotValidationError(
                    f"import from '{node.module or '.'}' is not allowed "
                    f"(allowed: {', '.join(sorted(ALLOWED_IMPORTS - {'__future__'}))})"
                )
        elif isinstance(node, ast.Name):
            if node.id in BANNED_NAMES:
                raise BotValidationError(f"use of '{node.id}' is not allowed")
        elif isinstance(node, ast.Attribute):
            # Blocks sandbox escapes via __globals__ / __subclasses__ / etc.
            # Name-mangled privates (self.__cache) don't end in '__' so pass.
            if node.attr.startswith("__") and node.attr.endswith("__"):
                raise BotValidationError(
                    f"dunder attribute access ('.{node.attr}') is not allowed"
                )
            if node.attr in BANNED_ATTRS:
                raise BotValidationError(f"use of '.{node.attr}' is not allowed")
        elif isinstance(node, ast.ClassDef):
            for item in node.body:
                if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)) and item.name == "move":
                    move_classes.append(node.name)

    if not move_classes:
        raise BotValidationError(
            "no bot class found: the file must define a class with a "
            "move(self, g) method"
        )

    if expected_class and expected_class in move_classes:
        return expected_class
    return move_classes[-1]


def load_bot_class(code, class_name):
    """
    Exec validated source in a restricted namespace and return the bot class.
    Raises BotValidationError if execution fails or the class is missing.
    """
    proxies = {}

    def guarded_import(name, globals=None, locals=None, fromlist=(), level=0):
        root = name.split(".")[0]
        if type(fromlist) is list and (root == "numpy" or name in sys.modules):
            # An import statement passes a tuple. Compiled code, such as numpy's array.sum(), passes a list and
            # finds the module in sys.modules itself, so the bot gets nothing here.
            importlib.import_module(name)
            return None
        if level != 0 or root not in ALLOWED_IMPORTS or ("." in name and name not in ALLOWED_SUBMODULES):
            raise ImportError(f"import of '{name}' is not allowed")
        # "import a.b" binds a, while "from a.b import c" needs a.b itself.
        target = name if fromlist else root
        if root == "numpy":
            try:
                importlib.import_module("numpy")
            except ModuleNotFoundError:
                raise ImportError("numpy is not installed for this Python. cup.py installs it, or use: pip install numpy") from None
        if target not in proxies:
            proxies[target] = (
                _safe_game_proxy() if target == "pokemoncup"
                else _safe_playerinterface_proxy() if target == "playerinterface"
                else _public_proxy(target)
            )
        return proxies[target]

    safe_builtins = {n: getattr(_builtins, n) for n in SAFE_BUILTIN_NAMES if hasattr(_builtins, n)}
    safe_builtins["getattr"] = _guarded_getattr
    safe_builtins["hasattr"] = _guarded_hasattr
    safe_builtins["setattr"] = _guarded_setattr
    safe_builtins["__import__"] = guarded_import
    safe_builtins["__build_class__"] = _builtins.__build_class__

    namespace = {"__builtins__": safe_builtins, "__name__": "submitted_bot"}
    # dataclasses looks up a class's module by name, so give it an empty one.
    sys.modules["submitted_bot"] = types.ModuleType("submitted_bot")

    try:
        exec(compile(code, "<submitted_bot>", "exec"), namespace)  # noqa: S102 — sandboxed on purpose
    except Exception as e:
        raise BotValidationError(f"bot code failed to execute: {type(e).__name__}: {e}")

    cls = namespace.get(class_name)
    if cls is None or not isinstance(cls, type):
        raise BotValidationError(f"class '{class_name}' not found after executing the file")
    return cls


def _from_numpy(result):
    """Turns an action that numpy made, such as rng.choice(g.legal_actions), into a plain list."""
    np = sys.modules.get("numpy")
    if np is None:
        return result
    if type(result) is np.ndarray and result.ndim == 1 and result.size <= 5:
        result = result.tolist()
    if type(result) in (list, tuple) and len(result) <= 5:
        result = [x.item() if type(x) in (np.int64, np.int32) else x for x in result]
    return result


def _sanitize_action(result, picking=False):
    """Materialize a plain list of exact ints while still under the move timer,
    preventing hostile __index__/__len__ objects or huge lists from escaping."""
    result = _from_numpy(result)
    if picking and type(result) in (list, tuple) and len(result) == 4:
        result = [2, *result]
    if type(result) not in (list, tuple) or not (len(result) == 5 if picking else 2 <= len(result) <= 5) or not all(type(x) is int for x in result):
        raise ValueError("pick() must return four indexes of g.team, such as [0, 1, 2, 3]" if picking
                         else "move() must return a list of ints from g.legal_actions, such as [0, 1]")
    return list(result)


class TimedBot:
    """
    Wraps a bot class with a clock for the whole game. The engine
    treats raised Exceptions like any bot crash (it plays the first legal
    choice) and counts timeouts separately.

    With self, one instance is kept for the whole match: move(self, g). The
    Camel Up styles also work: move(player, g) and move(self, player, g).
    """

    def __init__(self, cls, clock_s=25.0):
        self._wants_player, self._bound, need_instance = {}, {}, False
        for name in ("pick", "move"):
            method = getattr(cls, name, None)
            if method is None:
                continue  # without pick(), the engine's first choice is used
            raw = inspect.getattr_static(cls, name)
            pos = [
                p for p in inspect.signature(method).parameters.values()
                if p.kind in (inspect.Parameter.POSITIONAL_ONLY, inspect.Parameter.POSITIONAL_OR_KEYWORD)
            ]
            req = [p for p in pos if p.default is inspect.Parameter.empty]
            is_bound = not isinstance(raw, (staticmethod, classmethod)) and (
                (bool(pos) and pos[0].name == "self") or len(req) == 3
            )
            arity = (len(req) if req else len(pos)) - is_bound
            if arity not in (1, 2):
                raise ValueError(f"{name}() must be {name}(self, g)")
            self._wants_player[name] = arity == 2
            self._bound[name] = is_bound
            need_instance = need_instance or is_bound
        self._cls = cls
        self._target = cls() if need_instance else cls
        self.clock = clock_s  # seconds left
        self.timeouts = 0

    def move(self, player, g):
        """Asks the bot for one decision: pick() before the battle, and move() during it."""
        name = "pick" if g.phase == "teampreview" else "move"
        if name not in self._wants_player:
            return g.fallback
        if self.clock <= 0:
            self.timeouts += 1
            raise RuntimeError("out of time")
        timed_out = False

        def _on_alarm(signum, frame):
            nonlocal timed_out
            timed_out = True
            raise MoveTimeout()

        previous = signal.signal(signal.SIGALRM, _on_alarm)
        # Repeating interval (50 ms) so even a bare `except:` cannot silently
        # eat a single-shot alarm and keep running indefinitely.
        signal.setitimer(signal.ITIMER_REAL, self.clock, 0.05)
        try:
            target = self._target if self._bound[name] else self._cls
            ask = getattr(target, name)
            result = ask(player, g) if self._wants_player[name] else ask(g)
            if timed_out:
                raise MoveTimeout()
            return _sanitize_action(result, picking=name == "pick")
        except MoveTimeout:
            self.timeouts += 1
            raise RuntimeError("out of time") from None
        except SystemExit:
            raise
        except BaseException as e:
            if timed_out:
                self.timeouts += 1
                raise RuntimeError("out of time") from None
            raise RuntimeError(f"bot raised {type(e).__name__}: {str(e)[:100_000]}") from None
        finally:
            left, _ = signal.setitimer(signal.ITIMER_REAL, 0)
            self.clock = 0 if timed_out else left
            signal.signal(signal.SIGALRM, previous)
