// Combines two edits of the same record made on different devices. Pure logic,
// no storage: `base` is the version both devices started from, `mine` is this
// device's version and `theirs` is the one that reached the server first.
//
// Each field is taken from whichever side changed it. If both sides changed the
// same field to different values, this device's value is kept and the other one
// is reported as a clash, so the app can tell the person instead of hiding it.

// Fields that only make sense together: an amount's sign depends on the kind of
// category, and `notes` marks money in. They are taken from one side as a unit.
const TOGETHER = { tx: ['cat', 'amount', 'notes'] };

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isList = (v) => Array.isArray(v) && v.every((x) => !isObject(x) && !Array.isArray(x));

export function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => same(a[k], b[k]));
}

/** Lists of plain values (like account names): keep additions and removals from both sides. */
function mergeList(base, mine, theirs) {
  const removedThere = base.filter((x) => !theirs.includes(x));
  const addedThere = theirs.filter((x) => !base.includes(x) && !mine.includes(x));
  return [...mine.filter((x) => !removedThere.includes(x)), ...addedThere];
}

function mergeFields(base, mine, theirs, path, clashes) {
  const out = {};
  const take = (key, value) => {
    if (value !== undefined) out[key] = value;
  };
  for (const key of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const b = base[key],
      m = mine[key],
      t = theirs[key];
    if (same(m, t) || same(t, b)) take(key, m);
    else if (same(m, b)) take(key, t);
    else if (isObject(m) && isObject(t)) take(key, mergeFields(isObject(b) ? b : {}, m, t, [...path, key], clashes));
    else if (isList(m) && isList(t)) take(key, mergeList(isList(b) ? b : [], m, t));
    else {
      take(key, m);
      clashes.push({ field: [...path, key].join('.'), kept: m, other: t });
    }
  }
  return out;
}

/** @returns {{ value: object, clashes: { field: string, kept: any, other: any }[] }} */
export function mergeRecord(base, mine, theirs) {
  const from = base || {};
  const clashes = [];
  const unit = TOGETHER[mine.kind] || [];
  const changed = (side) => unit.some((k) => !same(side[k], from[k]));
  if (changed(mine) && changed(theirs)) {
    unit
      .filter((k) => !same(mine[k], theirs[k]))
      .forEach((k) => clashes.push({ field: k, kept: mine[k], other: theirs[k] }));
    theirs = { ...theirs, ...Object.fromEntries(unit.map((k) => [k, mine[k]])) };
  }
  return { value: mergeFields(from, mine, theirs, [], clashes), clashes };
}
