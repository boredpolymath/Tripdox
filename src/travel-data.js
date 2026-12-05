const incidentTypes = [
  ['delay', 'Travel delay'], ['cancellation', 'Cancellation'], ['baggage-loss', 'Lost or delayed baggage'],
  ['medical', 'Medical incident'], ['other', 'Other'],
];
const incidentStatuses = [['open', 'Open'], ['resolved', 'Resolved']];
const contactMethods = [['phone', 'Phone'], ['email', 'Email'], ['reference', 'Reference or address']];
const claimStatuses = [
  ['draft', 'Draft'], ['submitted', 'Submitted'], ['reviewing', 'Under review'], ['approved', 'Approved'],
  ['partially_approved', 'Partially approved'], ['denied', 'Denied'], ['closed', 'Closed'],
];
const scenarioTypes = incidentTypes.filter(([code]) => code !== 'other');
const evidenceTypes = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf',
};
const evidenceLimit = 20 * 1024 * 1024;
const attachmentBudget = 40 * 1024 * 1024;
const workspaceLimit = 5 * 1024 * 1024;
const maxBackupBytes = workspaceLimit + Math.ceil(attachmentBudget / 3) * 4 + 512 * 1024;
const freshTripTools = () => ({ budget: [], scenarios: [], contingency: [], contacts: [], incidents: [], claims: [] });

function normalizeWorkspace(state) {
  return { trips: state.trips.map((trip) => Object.hasOwn(trip, 'tools') ? trip : { ...trip, tools: freshTripTools() }), appearance: state.appearance };
}

function *allEvidence(state) {
  for (const trip of state.trips) for (const incident of trip.tools?.incidents || []) yield* incident.evidence;
}

function estimateWorkspaceSize(state) {
  const bytes = new Blob([JSON.stringify(state)]).size;
  return [...allEvidence(state)].reduce((total, entry) => total + entry.size, bytes);
}

function checkStorageLimits(state) {
  check(new Blob([JSON.stringify(state)]).size <= workspaceLimit - 1024,
    'The workspace has reached its text storage limit. Export a backup and remove unused records.');
  const bytes = [...allEvidence(state)].reduce((sum, entry) => sum + entry.size, 0);
  check(bytes <= attachmentBudget, 'The workspace has reached its 40 MB attachment limit. Export a backup and remove an attachment before adding more.');
}

const currencyCode = (value) => typeof value === 'string' && /^[A-Z]{3}$/.test(value);
const localMoment = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) && isDate(value.slice(0, 10));
const optionalDate = (value) => value === '' || isDate(value);
const enteredAmount = (value) => value !== '' && amount(value);

function cents(amount) {
  const [whole, fraction = ''] = amount.split('.');
  return BigInt(whole || '0') * 100n + BigInt(fraction.padEnd(2, '0'));
}

function decimalFromCents(amount) {
  return (amount / 100n).toString() + '.' + String(amount % 100n).padStart(2, '0');
}

function scenarioLoss({ atRisk, additional, refunds }) {
  return cents(atRisk) + cents(additional) - cents(refunds);
}

function validateTripTools(trip, claimId) {
  const tools = trip.tools;
  const groups = ['budget', 'scenarios', 'contingency', 'contacts', 'incidents', 'claims'];
  check(keySet(tools, groups) && groups.every((name) => Array.isArray(tools[name])), 'A trip has invalid trip tools.');
  function records(list, label, keys, valid) {
    for (const item of list) {
      check(keySet(item, ['id', ...keys]) && valid(item), label + ' contains invalid fields.');
      claimId(item.id, label);
    }
  }
  records(tools.budget, 'A budget entry', ['label', 'amount', 'currency'], (item) =>
    required(item.label, 120) && enteredAmount(item.amount) && currencyCode(item.currency));
  records(tools.scenarios, 'A planning scenario', ['kind', 'amount', 'atRisk', 'additional', 'refunds', 'currency', 'assumptions'], (item) =>
    hasOption(scenarioTypes, item.kind) && enteredAmount(item.amount) && enteredAmount(item.atRisk)
      && amount(item.additional) && amount(item.refunds) && currencyCode(item.currency) && isText(item.assumptions)
      && cents(item.amount) === scenarioLoss(item));
  records(tools.contingency, 'A contingency plan', ['label', 'steps'], (item) =>
    required(item.label, 120) && required(item.steps, 2000));
  records(tools.contacts, 'A contact', ['label', 'method', 'value', 'notes'], (item) =>
    required(item.label, 120) && hasOption(contactMethods, item.method) && required(item.value, 180) && isText(item.notes));
  records(tools.incidents, 'An incident', ['title', 'kind', 'when', 'status', 'notes', 'events', 'expenses', 'evidence'], (item) =>
    required(item.title, 120) && hasOption(incidentTypes, item.kind) && localMoment(item.when)
      && hasOption(incidentStatuses, item.status) && isText(item.notes)
      && ['events', 'expenses', 'evidence'].every((key) => Array.isArray(item[key])));
  const incidentReferences = new Map();
  for (const incident of tools.incidents) {
    records(incident.events, 'A timeline event', ['when', 'text'], (item) =>
      localMoment(item.when) && required(item.text, 2000));
    records(incident.expenses, 'An incident expense', ['label', 'date', 'amount', 'currency', 'notes'], (item) =>
      required(item.label, 120) && isDate(item.date) && enteredAmount(item.amount) && currencyCode(item.currency) && isText(item.notes));
    records(incident.evidence, 'An attachment', ['name', 'type', 'size', 'hash', 'addedAt', 'data'], (item) =>
      required(item.name, 180) && Object.hasOwn(evidenceTypes, item.type) && Number.isSafeInteger(item.size)
      && item.size > 0 && item.size <= evidenceLimit && typeof item.hash === 'string' && /^[a-f0-9]{64}$/.test(item.hash)
      && isTimestamp(item.addedAt) && item.data instanceof Blob && item.data.size === item.size && item.data.type === item.type);
    incidentReferences.set(incident.id, {
      expenses: new Set(incident.expenses.map(({ id }) => id)),
      evidence: new Set(incident.evidence.map(({ id }) => id)),
    });
  }
  const policyIds = new Set(trip.policies.map(({ id }) => id));
  const uniqueReferences = (selected, ids) => Array.isArray(selected)
    && new Set(selected).size === selected.length
    && selected.every((id) => ids.has(id));
  records(tools.claims, 'A claim', ['title', 'incidentId', 'policyId', 'status', 'date', 'claimed', 'reimbursed', 'currency', 'notes', 'expenseIds', 'evidenceIds', 'requirements'], (item) => {
    const incident = incidentReferences.get(item.incidentId);
    return required(item.title, 120) && incident && policyIds.has(item.policyId)
      && hasOption(claimStatuses, item.status) && optionalDate(item.date) && amount(item.claimed) && amount(item.reimbursed)
      && currencyCode(item.currency) && isText(item.notes) && Array.isArray(item.requirements)
      && uniqueReferences(item.expenseIds, incident.expenses) && uniqueReferences(item.evidenceIds, incident.evidence);
  });
  for (const claim of tools.claims) {
    records(claim.requirements, 'A claim requirement', ['text', 'source', 'done'], (item) =>
      required(item.text, 2000) && isText(item.source) && typeof item.done === 'boolean');
  }
}

// File signatures are checked locally before an attachment is saved.
function evidenceType(bytes) {
  const starts = (...signature) => signature.every((byte, index) => bytes[index] === byte);
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (starts(0x52, 0x49, 0x46, 0x46) && [0x57, 0x45, 0x42, 0x50].every((value, index) => bytes[index + 8] === value)) return 'image/webp';
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return 'application/pdf';
  return '';
}

async function evidenceDigest(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function evidenceFilename(filename, type) {
  const extension = evidenceTypes[type];
  const name = filename.replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '-').replace(/^\.+/, '').trim().slice(0, 130);
  return (name || 'attachment') + extension;
}

async function createEvidence(file) {
  check(file?.size > 0, 'Choose a receipt or another evidence file.');
  check(file.size <= evidenceLimit, 'Each attachment can be up to 20 MB.');
  const type = evidenceType(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  check(type, 'Choose a PDF, JPEG, PNG, or WebP file.');
  const data = file.slice(0, file.size, type);
  return { id: newId(), name: evidenceFilename(file.name, type), type, size: data.size,
    hash: await evidenceDigest(await data.arrayBuffer()), addedAt: stamp(), data };
}

async function checkedEvidenceBytes(item) {
  const bytes = new Uint8Array(await item.data.arrayBuffer());
  check(item.size === bytes.length && item.type === evidenceType(bytes) && item.hash === await evidenceDigest(bytes),
    'An attachment failed its integrity check: ' + item.name);
  return bytes;
}

function encodeEvidence(bytes) {
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += 16384) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 16384)));
  }
  return btoa(chunks.join(''));
}

async function hydrateEvidence(state) {
  let total = 0;
  for (const item of allEvidence(state)) {
    check(isObject(item) && typeof item.data === 'string' && Number.isSafeInteger(item.size)
      && item.size > 0 && item.size <= evidenceLimit && item.data.length === 4 * Math.ceil(item.size / 3)
      && typeof item.type === 'string' && Object.hasOwn(evidenceTypes, item.type), 'A backup attachment has invalid data.');
    total += item.size;
    check(total <= attachmentBudget, 'This backup exceeds the 40 MB attachment limit.');
    let decoded;
    try {
      decoded = Uint8Array.from(atob(item.data), (value) => value.charCodeAt(0));
    } catch {
      throw new Error('A backup attachment is not valid base64.');
    }
    item.data = new Blob([decoded], { type: item.type });
    await checkedEvidenceBytes(item);
  }
}

const zipCrcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function zipCrc(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ zipCrcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

const workspaceBackupEntry = 'Tripdox-backup.json';

async function readBackupPayload(file) {
  const signature = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (signature.join(',') !== '80,75,3,4') return file.text();

  // Tripdox writes one stored JSON entry. Read it without extracting any paths.
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const name = new TextEncoder().encode(workspaceBackupEntry);
  const payloadStart = 30 + name.length;
  const centralSize = 46 + name.length;
  const end = bytes.length - 22;
  const directory = end - centralSize;
  check(directory >= payloadStart, 'This ZIP backup is incomplete.');
  const size = directory - payloadStart;
  check(view.getUint16(6, true) === 0x0800 && view.getUint16(8, true) === 0
    && view.getUint16(26, true) === name.length && view.getUint16(28, true) === 0
    && view.getUint32(18, true) === size && view.getUint32(22, true) === size
    && name.every((byte, index) => bytes[30 + index] === byte && bytes[directory + 46 + index] === byte)
    && view.getUint32(directory, true) === 0x02014b50
    && bytes.subarray(4, 30).every((byte, index) => byte === bytes[directory + 6 + index])
    && view.getUint16(directory + 32, true) === 0 && view.getUint32(directory + 42, true) === 0
    && view.getUint32(end, true) === 0x06054b50 && view.getUint32(end + 4, true) === 0
    && view.getUint16(end + 8, true) === 1 && view.getUint16(end + 10, true) === 1
    && view.getUint32(end + 12, true) === centralSize && view.getUint32(end + 16, true) === directory
    && view.getUint16(end + 20, true) === 0, 'Choose a ZIP backup exported by Tripdox.');
  const payload = bytes.subarray(payloadStart, directory);
  check(zipCrc(payload) === view.getUint32(14, true), 'This ZIP backup failed its integrity check.');
  return new TextDecoder().decode(payload);
}

function makeZip(entries) {
  const encoder = new TextEncoder();
  const bodies = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;
  const now = new Date();
  const dosDate = ((Math.min(2107, Math.max(1980, now.getFullYear())) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);

  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const bytes = typeof entry.data === 'string' ? encoder.encode(entry.data) : entry.data;
    const crc = zipCrc(bytes);

    const local = new Uint8Array(30);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true);
    localView.setUint16(10, dosTime, true);
    localView.setUint16(12, dosDate, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, bytes.length, true);
    localView.setUint32(22, bytes.length, true);
    localView.setUint16(26, name.length, true);
    bodies.push(local, name, bytes);

    const central = new Uint8Array(46);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    central.set(local.subarray(4, 28), 6);
    centralView.setUint32(42, offset, true);
    directory.push(central, name);
    directorySize += central.length + name.length;
    offset += local.length + name.length + bytes.length;
  }
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, directorySize, true);
  endView.setUint32(16, offset, true);
  return new Blob([...bodies, ...directory, end], { type: 'application/zip' });
}
