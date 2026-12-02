export const categories = [
  ['cancellation', 'Trip cancellation'], ['interruption', 'Trip interruption'],
  ['delay', 'Travel delay'], ['medical', 'Emergency medical'],
  ['evacuation', 'Medical evacuation'], ['baggage-loss', 'Baggage loss'],
  ['baggage-delay', 'Baggage delay'], ['rental', 'Rental car damage'],
];
export const policyTypes = [
  ['travel', 'Travel insurance'], ['card', 'Credit card benefit'],
  ['health', 'Health insurance'], ['other', 'Other'],
];
export const statuses = [['unknown', 'Unknown'], ['covered', 'Covered'], ['excluded', 'Excluded']];
export const emptyWorkspace = () => ({ trips: [], appearance: 'light' });
const schemaVersion = 2;
let database;

function connect() {
  if (database) return Promise.resolve(database);
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('travelshield', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('workspace');
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close other Tripdox tabs and try again.'));
    request.onsuccess = () => {
      database = request.result;
      database.onversionchange = () => {
        database.close();
        database = undefined;
      };
      resolve(database);
    };
  });
}

export async function readWorkspace() {
  const db = await connect();
  return new Promise((resolve, reject) => {
    const request = db.transaction('workspace').objectStore('workspace').get('state');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(normalizeWorkspace(request.result || emptyWorkspace()));
  });
}

export async function updateWorkspace(change) {
  const db = await connect();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('workspace', 'readwrite');
    const store = transaction.objectStore('workspace');
    const request = store.get('state');
    let result;
    let cause;
    request.onsuccess = () => {
      try {
        result = normalizeWorkspace(change(normalizeWorkspace(request.result || emptyWorkspace())));
        validateWorkspace(result);
        store.put(result, 'state');
      } catch (error) {
        cause = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(cause || transaction.error || new Error('The local write was interrupted.'));
  });
}

export const newId = () => crypto.randomUUID();
export const stamp = () => new Date().toISOString();
export const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const isTimestamp = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
const isId = (value) => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const isText = (value, max = 2000) => typeof value === 'string' && value.length <= max;
const required = (value, max) => isText(value, max) && value.trim().length > 0;
const hasOption = (options, key) => options.some(([value]) => value === key);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const amount = (value) => value === '' || (typeof value === 'string' && /^\d{1,10}(?:\.\d{1,2})?$/.test(value));
const keySet = (value, keys) => isObject(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
const supportedTheme = (value) => ['system', 'light', 'dark'].includes(value);

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function validateTrip(trip, ids, legacy = false) {
  function claimId(value, label) {
    const normalized = typeof value === 'string' ? value.toLowerCase() : '';
    check(isId(value) && !ids.has(normalized), label + ' has an invalid or duplicate identifier.');
    ids.add(normalized);
  }
  const keys = ['id', 'name', 'destination', 'startDate', 'endDate', 'createdAt', 'updatedAt', 'policies', 'checklist', 'example'];
  if (!legacy) keys.push('tools');
  check(keySet(trip, keys)
    && required(trip.name, 90) && required(trip.destination, 120) && isDate(trip.startDate)
    && isDate(trip.endDate) && trip.startDate <= trip.endDate && isTimestamp(trip.createdAt) && isTimestamp(trip.updatedAt)
    && Array.isArray(trip.policies) && Array.isArray(trip.checklist) && typeof trip.example === 'boolean', 'A trip contains invalid fields.');
  claimId(trip.id, 'A trip');

  for (const policy of trip.policies) {
    check(keySet(policy, ['id', 'providerName', 'policyName', 'policyType', 'policyNumber', 'effectiveStart', 'effectiveEnd', 'createdAt', 'updatedAt', 'benefits'])
      && required(policy.providerName, 120) && required(policy.policyName, 120) && hasOption(policyTypes, policy.policyType)
      && isText(policy.policyNumber, 100) && (policy.effectiveStart === '' || isDate(policy.effectiveStart))
      && (policy.effectiveEnd === '' || isDate(policy.effectiveEnd))
      && (!policy.effectiveStart || !policy.effectiveEnd || policy.effectiveStart <= policy.effectiveEnd)
      && isTimestamp(policy.createdAt) && isTimestamp(policy.updatedAt) && Array.isArray(policy.benefits), 'A policy contains invalid fields.');
    claimId(policy.id, 'A policy');
    const seenCategories = new Set();
    for (const benefit of policy.benefits) {
      check(keySet(benefit, ['id', 'category', 'coverageStatus', 'limitAmount', 'currency', 'deductibleAmount', 'conditions', 'exclusions', 'requirements', 'sourceReference', 'verificationStatus', 'updatedAt'])
        && hasOption(categories, benefit.category) && !seenCategories.has(benefit.category)
        && hasOption(statuses, benefit.coverageStatus) && amount(benefit.limitAmount) && amount(benefit.deductibleAmount)
        && typeof benefit.currency === 'string' && /^[A-Z]{3}$/.test(benefit.currency)
        && ['conditions', 'exclusions', 'requirements', 'sourceReference'].every((key) => isText(benefit[key]))
        && ['user_entered', 'source_verified'].includes(benefit.verificationStatus)
        && (benefit.verificationStatus !== 'source_verified' || required(benefit.sourceReference, 2000))
        && isTimestamp(benefit.updatedAt), 'A coverage detail contains invalid fields.');
      claimId(benefit.id, 'A coverage detail');
      seenCategories.add(benefit.category);
    }
  }
  for (const item of trip.checklist) {
    check(keySet(item, ['id', 'text', 'done']) && required(item.text, 220) && typeof item.done === 'boolean', 'A checklist item contains invalid fields.');
    claimId(item.id, 'A checklist item');
  }
  if (!legacy) validateTripTools(trip, claimId);
}

function validateWorkspace(state) {
  const ids = new Set();
  for (const trip of state.trips) validateTrip(trip, ids);
  checkStorageLimits(state);
}

export async function serialize(workspace) {
  const backup = structuredClone(normalizeWorkspace(workspace));
  for (const item of allEvidence(backup)) item.data = encodeEvidence(await checkedEvidenceBytes(item));
  return JSON.stringify({ schemaVersion, exportedAt: stamp(), ...backup });
}

export async function validateImport(file) {
  check(file.size <= maxBackupBytes + 256, 'This backup is larger than the supported import size.');
  const payload = await readBackupPayload(file);
  let backup;
  try {
    backup = JSON.parse(payload);
  } catch {
    throw new Error('This file could not be read. Choose a Tripdox ZIP or a Tripdox or TravelShield JSON backup.');
  }
  check(isObject(backup) && [1, schemaVersion].includes(backup.schemaVersion), 'This backup version is unsupported.');
  check(keySet(backup, ['schemaVersion', 'exportedAt', 'trips', 'appearance']) && isTimestamp(backup.exportedAt)
    && Array.isArray(backup.trips) && supportedTheme(backup.appearance), 'This backup has missing or invalid workspace fields.');
  if (backup.schemaVersion === 1) {
    const ids = new Set();
    for (const trip of backup.trips) validateTrip(trip, ids, true);
    backup.trips = normalizeWorkspace(backup).trips;
  } else {
    // Validate the container before walking any attachment payloads.
    for (const trip of backup.trips) {
      check(isObject(trip) && isObject(trip.tools) && Array.isArray(trip.tools.incidents)
        && trip.tools.incidents.every((incident) => isObject(incident) && Array.isArray(incident.evidence)), 'The backup contains invalid incident records.');
    }
    await hydrateEvidence(backup);
  }
  validateWorkspace(backup);
  return backup;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
}

export function mergeBackup(workspace, backup) {
  const byId = new Map(workspace.trips.map((trip) => [trip.id.toLowerCase(), trip]));
  for (const incoming of backup.trips) {
    const id = incoming.id.toLowerCase();
    const current = byId.get(id);
    if (current) {
      check(JSON.stringify(canonical(current)) === JSON.stringify(canonical(incoming)),
        '“' + incoming.name + '” conflicts with an existing trip. Existing records were kept.');
    } else {
      byId.set(id, incoming);
    }
  }
  const trips = [...byId.values()];
  return { trips, appearance: workspace.trips.length ? workspace.appearance : backup.appearance };
}

export function applyTripChange(workspace, tripId, change) {
  const trip = workspace.trips.find(({ id }) => id === tripId);
  check(trip, 'This trip was removed in another tab.');
  change(trip);
  trip.updatedAt = stamp();
  return workspace;
}
