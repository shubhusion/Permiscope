# Evidence

Permiscope provides verifiable evidence of what your agent did.

## Adversarial Eval Corpus

A versioned corpus of adversarial decisions runs on every CI job:

```
62/62 passing (corpus v1.2.0, 100%)
```

## Red-Team Gate

`npm run redteam` reports attack success rate (ASR) and false-positive rate (FPR):

```
ASR: 100.0% (all must-block cases blocked)
FPR: 0.0% (no benign cases blocked)
```

## Audit Chain

Actions are recorded as hash-linked INTENT and RESULT records. With `PERMISCOPE_AUDIT_SECRET`, entries are HMAC-signed. Segment heads make tail truncation visible.

```bash
permiscope verify ./logs/audit.log
```

## Hook Decision Records

Every native hook verdict is hash-chained and optionally HMAC-signed:

```bash
permiscope audit show .permiscope/logs/hooks
permiscope verify .permiscope/logs/hooks
```
