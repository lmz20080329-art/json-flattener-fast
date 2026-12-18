import { readdirSync, readFileSync, openSync, writeSync, closeSync } from "node:fs";
import { join } from "node:path";

// Flatten a JSON array of row objects into dotted-column CSV, fast.
//
// JSON.parse does all decoding (string escapes, numbers, nested arrays),
// which beats any hand-written scanner. The walk then only has to intern
// column names and record cell text:
//
// - A path tree keyed by single keys caches each leaf path's column index,
//   so repeated rows never re-hash a long dotted name. A flat dictionary by
//   full dotted name resolves a node the first time it is a leaf, which is
//   what merges a dotted key ("a.b") with the same nested path (a -> b)
//   into one column. Both dictionaries have no prototype, so keys like
//   __proto__ and constructor are ordinary names.
// - Cells are stored in one flat [columnIndex, fieldText, ...] array with
//   per-row start offsets. Null and empty-string cells name their column
//   but store nothing (they print empty, like a missing field).
// - Output rows scatter into a fields array and join, except sparse rows
//   (few cells, many columns), which insertion-sort their pairs by column
//   rank and build the line from comma runs instead of allocating and
//   joining a mostly-empty array per row.
// - Lines are written in batches rather than as one giant string.
// - Column order is JavaScript's default string sort (UTF-16 code units),
//   applied once to the interned names; rows then emit by column rank.

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const inName = readdirSync(inputDir).find((n) => n.endsWith(".in"));
const rowsIn = JSON.parse(readFileSync(join(inputDir, inName), "utf8"));

// Quote exactly when the field holds a comma, quote, LF or CR; double quotes.
function quote(s) {
  return s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")
    ? '"' + s.replaceAll('"', '""') + '"'
    : s;
}

const colIndex = Object.create(null); // full dotted name -> column index
const colNames = [];
const flat = []; // idx, text, idx, text, ... across all rows
const starts = new Int32Array(rowsIn.length + 1);
// Path-tree node: [kids dict, full dotted name, column index or -1]
const root = [Object.create(null), "", -1];

function walk(obj, node) {
  const kids = node[0];
  for (const k in obj) {
    const v = obj[k];
    let kid = kids[k];
    if (kid === undefined) {
      kid = [Object.create(null), node === root ? k : node[1] + "." + k, -1];
      kids[k] = kid;
    }
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      walk(v, kid); // nested plain object: flatten ({} names no column)
      continue;
    }
    let idx = kid[2];
    if (idx < 0) {
      idx = colIndex[kid[1]];
      if (idx === undefined) {
        idx = colNames.length;
        colIndex[kid[1]] = idx;
        colNames.push(kid[1]);
      }
      kid[2] = idx;
    }
    if (v === null || v === "") continue; // empty cell, column already named
    flat.push(
      idx,
      typeof v === "string"
        ? quote(v)
        : typeof v === "object"
          ? quote(JSON.stringify(v)) // array cell, kept as compact JSON
          : String(v), // number (String is JSON.stringify's form) or boolean
    );
  }
}

for (let i = 0; i < rowsIn.length; i++) {
  starts[i] = flat.length;
  walk(rowsIn[i], root);
}
starts[rowsIn.length] = flat.length;

// Rank of each column index in JS default (UTF-16 code unit) sorted order.
const sorted = colNames.slice().sort();
const rank = new Int32Array(colNames.length);
for (let i = 0; i < sorted.length; i++) rank[colIndex[sorted[i]]] = i;
const ncols = sorted.length;
const emptyRow = ncols > 1 ? ",".repeat(ncols - 1) : "";
const commas = ",".repeat(Math.max(0, ncols - 1));

const fd = openSync(join(outputDir, inName.slice(0, -3) + ".out"), "w");
let chunk = [sorted.map(quote).join(","), "\n"];
let chunkLen = chunk[0].length + 1;

for (let r = 0; r < rowsIn.length; r++) {
  const a = starts[r];
  const b = starts[r + 1];
  const np = (b - a) >> 1;
  let line;
  if (np === 0) {
    line = emptyRow;
  } else if (np <= 32 && np * 6 < ncols) {
    // Sparse row: insertion-sort pairs in place by rank, build from runs.
    for (let j = a + 2; j < b; j += 2) {
      const idx = flat[j];
      const t = flat[j + 1];
      const rk = rank[idx];
      let m = j - 2;
      while (m >= a && rank[flat[m]] > rk) {
        flat[m + 2] = flat[m];
        flat[m + 3] = flat[m + 1];
        m -= 2;
      }
      flat[m + 2] = idx;
      flat[m + 3] = t;
    }
    let s = "";
    let prev = 0;
    for (let j = a; j < b; j += 2) {
      const rk = rank[flat[j]];
      s += commas.slice(0, j === a ? rk : rk - prev + 1) + flat[j + 1];
      prev = rk + 1;
    }
    if (prev < ncols) s += commas.slice(0, ncols - prev);
    line = s;
  } else {
    const fields = new Array(ncols);
    for (let j = a; j < b; j += 2) fields[rank[flat[j]]] = flat[j + 1];
    line = fields.join(",");
  }
  chunk.push(line, "\n");
  chunkLen += line.length + 1;
  if (chunkLen > 65536) {
    writeSync(fd, chunk.join(""));
    chunk = [];
    chunkLen = 0;
  }
}
if (chunk.length > 0) writeSync(fd, chunk.join(""));
closeSync(fd);
