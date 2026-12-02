# Permiscope Python SDK

A dependency-free client for the Permiscope governance sidecar. It uses only the
Python standard library.

> **Release status:** packaging is prepared but not yet published to PyPI. Once
> v2.2.0 is published, install with `pip install permiscope`. Until then, run from a
> checkout with `PYTHONPATH=python python python/example_agent.py`.

## Install

```bash
pip install permiscope
```

## Start the sidecar

```bash
PERMISCOPE_SIDECAR_TOKEN=dev-token npx permiscope serve
```

It binds to `127.0.0.1:8787` by default. Override with `PERMISCOPE_SIDECAR_HOST`
and `PERMISCOPE_SIDECAR_PORT`. Non-loopback binding is refused unless the sidecar
is created programmatically with `allowRemote: true`.

## Use it

```python
from permiscope import Permiscope

scope = Permiscope(token="dev-token")

decision = scope.decide("run_command", {"command": "echo hello"})
if scope.allowed("read_file", {"path": "config.json"}):
    ...

result = scope.execute(
    "run_command",
    {"command": "echo governed"},
    idempotency_key="operation-1",
)
print(result["decision"], result["success"], result.get("outcome"))
```

Run the complete example from a checkout with
`PYTHONPATH=python python python/example_agent.py`, or `python example_agent.py` from this
directory once the package is installed. The sidecar must be running.

## API

- `decide(action_name, parameters=None, reason=None) -> str` — policy decision only.
- `allowed(...) -> bool` — convenience wrapper for `decide(...) == "ALLOW"`.
- `execute(...) -> dict` — governed execution with `{ decision, success, output, error }`.
- `PermiscopeError` — raised on HTTP errors, unreachable sidecar, or invalid JSON.
