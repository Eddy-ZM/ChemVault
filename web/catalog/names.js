let pending;

// This index contains only public names, identifiers and pinned model references.
// A query is never part of its URL. No network calls to PubChem while typing.
export function compoundNames() {
  if (!pending) pending = fetch('/v1/compound-names.json', {
    credentials:'omit', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(6000)
  }).then(response => {
    if (!response.ok) throw new Error();
    return response.json();
  }).then(rows => {
    if (!Array.isArray(rows) || !rows.length ||
        rows.some(row=>!Number.isSafeInteger(row.cid||row.publicCid) || typeof row.title!=='string')) throw new Error();
    return rows;
  }).catch(() => {
    pending = null;
    throw new Error('Could not load the name index. Check the connection and try again.');
  });
  return pending;
}
