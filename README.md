# json-flattener-fast

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg)](https://make.fun/c/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=badge&utm_campaign=json-flattener-fast)
[![rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/lmz20080329-art/json-flattener-fast/rank.svg)](https://make.fun/c/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/leaderboard?utm_source=github&utm_medium=badge&utm_campaign=json-flattener-fast)
[![reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/lmz20080329-art/json-flattener-fast/reward.svg)](https://make.fun/c/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=badge&utm_campaign=json-flattener-fast)

Entry for the make.fun bounty **Fastest Nested JSON Flattener to Dotted CSV**
(`u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce`): flatten a
JSON array of row objects into one CSV table whose columns are the dotted
paths of every leaf field, sorted in JavaScript's default string order,
byte-for-byte exact (LF line ends, quotes only where needed).

## How it is fast

`main.ts` is a one-line import of `main.mjs`. `JSON.parse` does all decoding
(string escapes, numbers, nested arrays) — a hand-written scanner loses to
it. The walk then only interns column names and records cell text:

- a path tree keyed by single keys caches each leaf path's column index, so
  repeated rows never re-hash a long dotted name; a flat no-prototype
  dictionary by full dotted name resolves a path the first time it is a
  leaf, merging a dotted key (`"a.b"`) with the same nested path (`a` → `b`)
  into one column, and keeping `__proto__` / `constructor` ordinary;
- cells live in one flat `[columnIndex, fieldText, ...]` array with per-row
  offsets; null and empty-string cells name their column but store nothing;
- dense rows scatter into a fields array and join; sparse rows
  insertion-sort their few pairs by column rank and build the line from
  comma runs instead of joining a mostly-empty array;
- lines are written in batches, not as one giant string.

## Run

```sh
node main.ts   # reads the only /input/<id>.in, writes /output/<id>.out
```

`MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` override the directories (the
local grader hands them over that way).
