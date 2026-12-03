# Permiscope Python SDK

A dependency-free client for the Permiscope governance sidecar. It uses only the
Python standard library.

## Install

```bash
pip install permiscope
```

## Start the sidecar

```bash
PERMISCOPE_SIDECAR_TOKEN=dev-token PERMISCOPE_AUDIT_SECRET=dev-signing-key npx permiscope@2.2.2 serve
```

It binds to `127.0.0.1:8787` by default. Override with `PERMISCOPE_SIDECAR_HOST`
and `PERMISCOPE_SIDECAR_PORT`. The stock sidecar declines requests requiring
interactive approval. Use a signing secret for real deployments. Non-loopback binding is refused unless the sidecar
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
- `execute(...) -> dict` — governed execution with decision, output, and structured execution
  and evidence status. It accepts an optional `idempotency_key`.
- `PermiscopeError` — raised on HTTP errors or an unreachable sidecar.
