const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ Blob, TextEncoder, TextDecoder, Uint8Array, DataView, crypto: globalThis.crypto, atob, btoa, structuredClone });
const storage = fs.readFileSync('src/store.js', 'utf8').replace(/^export /gm, '');
const travelData = fs.readFileSync('src/travel-data.js', 'utf8');
vm.runInContext(storage + '\n' + travelData, context);

test('restores a backup with a hashed attachment from ZIP and legacy JSON', async () => {
  const result = await vm.runInContext(`(async () => {
    const id = newId();
    const now = stamp();
    const data = new Blob([Uint8Array.of(137,80,78,71,13,10,26,10)], { type: 'image/png' });
    const evidence = { id: newId(), name: 'receipt.png', type: 'image/png', size: data.size,
      hash: await evidenceDigest(await data.arrayBuffer()), addedAt: now, data };
    const trip = { id, name: 'Example', destination: 'Lisbon', startDate: '2027-05-10', endDate: '2027-05-17',
      createdAt: now, updatedAt: now, example: false, policies: [], checklist: [], tools: freshTripTools() };
    trip.tools.incidents.push({ id: newId(), title: 'Delayed flight', kind: 'delay', when: '2027-05-10T10:00',
      notes: '', status: 'open', events: [], expenses: [], evidence: [evidence] });
    const payload = await serialize({ trips: [trip], appearance: 'light' });
    const zip = makeZip([{ name: workspaceBackupEntry, data: payload }]);
    const stored = (await validateImport(zip)).trips[0].tools.incidents[0].evidence[0];
    const legacy = (await validateImport(new Blob([payload]))).trips[0].tools.incidents[0].evidence[0];
    return [stored.hash === evidence.hash, legacy.hash === evidence.hash, stored.data.size];
  })()`, context);
  assert.deepEqual([...result], [true, true, 8]);
});

test('rejects corrupted or unrelated ZIPs', async () => {
  const damaged = vm.runInContext(`(async () => {
    const bytes = new Uint8Array(await makeZip([{ name: workspaceBackupEntry, data: '{}' }]).arrayBuffer());
    bytes[30 + workspaceBackupEntry.length] ^= 1;
    return readBackupPayload(new Blob([bytes]));
  })()`, context);
  await assert.rejects(damaged, /integrity check/);
  await assert.rejects(vm.runInContext("readBackupPayload(makeZip([{ name: 'claim.txt', data: 'claim' }]))", context), /ZIP backup/);
});
