'use strict';

function equal(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && equal(a[key], b[key]));
}

function mergeRecordIndex(records) {
  const index = new Map();
  for (const record of records) {
    const id = String(record.id);
    if (!index.has(id)) index.set(id, record);
  }
  return index;
}

function threeWay(base, local, remote, path = '', conflicts = [], choice = 'device') {
  if (equal(local, remote)) return local;
  if (equal(local, base)) return remote;
  if (equal(remote, base)) return local;

  const isRecordArray = records => Array.isArray(records) && records.every(record => record && typeof record === 'object' && record.id != null);
  if (isRecordArray(local) && isRecordArray(remote) && (base === undefined || isRecordArray(base))) {
    const localRecords = mergeRecordIndex(local);
    const remoteRecords = mergeRecordIndex(remote);
    const baseRecords = mergeRecordIndex(base || []);
    const ids = new Set([...localRecords.keys(), ...remoteRecords.keys(), ...baseRecords.keys()]);
    return Array.from(ids, id => threeWay(baseRecords.get(id), localRecords.get(id), remoteRecords.get(id), path + '/' + id, conflicts, choice))
      .filter(record => record !== undefined);
  }

  const isObject = value => value && typeof value === 'object' && !Array.isArray(value);
  if (isObject(local) && isObject(remote) && (base === undefined || isObject(base))) {
    const result = Object.create(null);
    const keys = new Set([...Object.keys(base || {}), ...Object.keys(local), ...Object.keys(remote)]);
    for (const key of keys) {
      const value = threeWay(Object.hasOwn(base || {}, key) ? base[key] : undefined,
        Object.hasOwn(local, key) ? local[key] : undefined,
        Object.hasOwn(remote, key) ? remote[key] : undefined, path + '/' + key, conflicts, choice);
      if (value !== undefined) result[key] = value;
    }
    return result;
  }

  conflicts.push(path || '/');
  return choice === 'cloud' ? remote : local;
}
