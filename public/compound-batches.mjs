// Batches are planning snapshots. Hide exact repeated sets without deleting any stored sheet.
export const batchFamily = name => name.replace(/ · Batch \d+$/, '');
const numberKey = value => {
  const text = String(value ?? '').trim();
  return text && Number.isFinite(Number(text)) ? Number(text) : text;
};
const numeric = ['equity', 'room', 'target', 'earned', 'minimum', 'risk'];
function batchKey(members) {
  if (members.length !== 9 || new Set(members.map(sheet => sheet.batch.label)).size !== 9) return null;
  return JSON.stringify(members.map(sheet => [
    sheet.batch.label, sheet.name.trim(),
    numberKey(sheet.values?.sheetLosses), numberKey(sheet.values?.sheetKeep),
    (sheet.accounts ?? []).map(account => [
      String(account.profile ?? ''), String(account.name ?? '').trim(), account.basis ?? 'equity',
      ...numeric.map(key => numberKey(account[key])),
    ]),
  ]).sort((a, b) => a[0].localeCompare(b[0])));
}
export function indexCompoundBatches(sheets) {
  const groups = new Map();
  for (const sheet of sheets) {
    if (!sheet.batch) continue;
    if (!groups.has(sheet.batch.id)) groups.set(sheet.batch.id, []);
    groups.get(sheet.batch.id).push(sheet);
  }
  const canonical = new Map();
  const aliases = new Map();
  for (const members of groups.values()) {
    const key = batchKey(members);
    if (!key) continue;
    const family = batchFamily(members[0].batch.name);
    const groupKey = JSON.stringify([family, key]);
    if (!canonical.has(groupKey)) {
      canonical.set(groupKey, members);
      continue;
    }
    const first = canonical.get(groupKey);
    for (const member of members) aliases.set(member.id, first.find(sheet => sheet.batch.label === member.batch.label).id);
  }
  return {
    aliases,
    visible: sheets.filter(sheet => !aliases.has(sheet.id)),
    matching(members) {
      const key = batchKey(members);
      return key && canonical.get(JSON.stringify([batchFamily(members[0].batch.name), key]));
    },
  };
}
