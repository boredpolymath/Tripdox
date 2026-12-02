import {
  applyTripChange, categories, emptyWorkspace, isDate, mergeBackup, newId, policyTypes,
  readWorkspace, serialize, stamp, statuses, updateWorkspace, validateImport,
} from './store.js';

const main = document.querySelector('main');
const dialog = document.querySelector('dialog');
const notice = document.querySelector('#notice');
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const refreshChannel = 'BroadcastChannel' in window ? new BroadcastChannel('travelshield-changes') : null;
let workspace = emptyWorkspace();
let storageError;
let updateWaiting = false;
let writing = false;
let noticeTimer;
let refreshPending = false;
let editorTrigger;
let boardFilter = 'all';
let selectedTripId;
let itineraryScroll = 0;

const iconPaths = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M8 14h2m4 0h2m-8 3h2"/>',
  plane: '<path d="m21 3-6 18-4-8-8-4 18-6ZM11 13l5-5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4m-4 4v2"/>',
  shield: '<path d="M12 22s7-3.4 7-10V5l-7-3-7 3v7c0 6.6 7 10 7 10Z"/><path d="m9 12 2 2 4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  case: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M8 7v14M16 7v14"/>',
  compare: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16M6 8h3M15 8h3M6 12h3M15 12h3"/>',
  pin: '<path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7M14 10v7"/>',
  list: '<path d="m3 7 2 2 3-3m-5 9 2 2 3-3M12 8h9m-9 8h9"/>',
};
const icon = (name) => '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + iconPaths[name] + '</svg>';
const escape = (value = '') => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const plural = (count, noun) => count + ' ' + noun + (count === 1 ? '' : 's');
const optionLabel = (choices, key) => choices.find(([value]) => value === key)?.[1] || '';
const options = (choices, current) => choices.map(([value, label]) => '<option value="' + escape(value) + '"' + (value === current ? ' selected' : '') + '>' + escape(label) + '</option>').join('');
const tripWithId = (id) => workspace.trips.find((item) => item.id === id);
const selectedTrip = () => tripWithId(selectedTripId);
const currentTrip = () => tripWithId(location.hash.slice(1).split('/')[1]);
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const dates = (trip) => dateFormat.formatRange(new Date(trip.startDate), new Date(trip.endDate));
const btn = (label, action, className = '', iconName = '', attrs = '') =>
  '<button type="button" class="button ' + className + '" data-action="' + action + '" ' + attrs + '>' + (iconName ? icon(iconName) : '') + escape(label) + '</button>';
const tag = (label, kind) => '<span class="tag ' + kind + '">' + escape(label) + '</span>';
const symbol = (name) => '<span class="symbol">' + icon(name) + '</span>';
function contentPage(title, content, { narrow = false } = {}) {
  return `<h1 class="visually-hidden" tabindex="-1">${escape(title)}</h1><div class="page-content${narrow ? ' page-narrow' : ''}">${content}</div>`;
}

function screenNavigation(view, trip, detail) {
  const context = trip || (view === 'settings' ? selectedTrip() : undefined);
  const briefing = context ? '#briefing/' + context.id : '#home';
  const fallback = view === 'briefing' ? '#home'
    : detail && context && ['coverage', 'incidents', 'claims'].includes(view) ? '#' + view + '/' + context.id
      : briefing;
  return `<nav class="screen-actions" aria-label="Screen navigation">
    ${btn('Back', 'screen-back', '', '', 'data-fallback="' + escape(fallback) + '"')}
    <a class="button" href="#home">Home</a>
  </nav>`;
}
const emptyActions = (actions) => '<div class="section-actions empty-actions">' + actions + '</div>';
const empty = (name, title, description, action) => '<div class="empty">' + symbol(name) + '<div><h3>' + escape(title) + '</h3><p>' + escape(description) + '</p></div>' + emptyActions(action) + '</div>';

function announce(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  noticeTimer = setTimeout(() => { notice.textContent = ''; }, 5200);
}


function setTheme() {
  document.documentElement.dataset.theme = workspace.appearance === 'system'
    ? (systemTheme.matches ? 'dark' : 'light') : workspace.appearance;
}

function tripSchedule(trip, today) {
  if (trip.example) return { label: 'Example trip', kind: 'example' };
  if (trip.endDate < today) return { label: 'Past trip', kind: 'past' };
  if (trip.startDate <= today) return { label: 'In progress', kind: 'active' };
  return { label: 'Upcoming', kind: 'upcoming' };
}

function localDateKey() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}

const policyCount = (trip) => trip.policies.length + (trip.policies.length === 1 ? ' policy' : ' policies');
const boardFilters = [['all', 'All trips'], ['upcoming', 'Upcoming'], ['active', 'In progress'], ['past', 'Past']];

function homeBriefingCard(trip, today) {
  const id = escape(trip.id);
  const { label, kind } = tripSchedule(trip, today);
  return `<article class="home-briefing-card" aria-labelledby="briefing-${id}">
    <header class="home-briefing-head">
      <span class="board-status ${kind}">${label}</span>
      <h2 id="briefing-${id}">${escape(trip.name)}</h2>
      <p class="trip-place">${icon('pin')}${escape(trip.destination)}</p>
      <p class="home-briefing-dates">${icon('calendar')}${escape(dates(trip))}</p>
    </header>
    <div class="home-briefing-actions">
      <a class="button primary brief-route" data-id="${id}" href="#briefing/${id}" aria-label="Open trip ${escape(trip.name)}"
        ${trip.id === selectedTripId ? 'aria-current="true"' : ''}>Open trip</a>
    </div>
  </article>`;
}

function renderTrips() {
  const today = localDateKey();
  const tripOrder = { active: 0, upcoming: 1, past: 2, example: 3 };
  const trips = [...workspace.trips].sort((a, b) => {
    const state = tripSchedule(a, today).kind;
    return tripOrder[state] - tripOrder[tripSchedule(b, today).kind]
      || (state === 'past' ? b.startDate.localeCompare(a.startDate) : a.startDate.localeCompare(b.startDate))
      || a.name.localeCompare(b.name);
  });
  const visible = trips.filter((trip) => boardFilter === 'all' || tripSchedule(trip, today).kind === boardFilter);
  const hasExample = trips.some((trip) => trip.example);
  const newTrip = btn('New trip', 'new-trip', 'primary', 'plus');
  main.innerHTML = `<h1 class="visually-hidden" tabindex="-1">Trip briefings</h1>
    <div class="page-content home-content${trips.length ? '' : ' home-content-empty'}">
      ${trips.length ? `<div class="home-filters">
        <div class="board-filters" role="group" aria-label="Filter trips by status">
          ${boardFilters.map(([key, label]) => btn(label, 'filter-board', 'board-filter', '', 'data-filter="' + key + '" aria-pressed="' + (boardFilter === key) + '"')).join('')}
        </div>
        <span class="route-count" role="status">${plural(visible.length, 'trip')}</span>
      </div>` : ''}
      ${visible.length
        ? '<div class="home-briefing-grid">' + visible.map((trip) => homeBriefingCard(trip, today)).join('') + '</div>'
        : `<div class="home-briefing-grid">
          ${trips.length
            ? '<section class="card"><h2>No trips match this filter</h2><p>Choose another status to see more trips.</p></section>'
            : `<section class="home-briefing-card home-sample">
              <div class="home-briefing-head">
                <h2>Where are you headed?</h2>
                <p>Add your travel dates, policies, and checklist to a trip briefing.</p>
                <img src="./assets/route-map.png" alt="" width="740" height="340">
              </div>
              <div class="home-briefing-actions">${newTrip}${btn('Open the Lisbon example', 'example')}</div>
            </section>`}
        </div>`}
      ${trips.length ? `<div class="section-actions route-actions">
        ${newTrip}
        ${!hasExample ? '<button class="text-button" type="button" data-action="example">Open the Lisbon example</button>' : ''}
      </div>` : ''}
    </div>`;
}

function renderTripBriefing(trip) {
  const { label, kind } = tripSchedule(trip, localDateKey());
  main.innerHTML = `
    <div class="phone-brief">
      <div class="page-content">
        <div class="briefing-overview">
          <header class="phone-brief-head">
            <span class="board-status ${kind}">${label}</span>
            <h1 id="phone-brief-title" tabindex="-1">${escape(trip.destination)}</h1>
            <p>${escape(trip.name)}</p>
            ${trip.example ? '<p class="example-note">Example trip with fictional policy terms.</p>' : ''}
            <div class="phone-date-range">${icon('calendar')} <span>${escape(dates(trip))}</span></div>
          </header>
          ${btn('Edit trip', 'edit-trip', 'primary briefing-details')}
        </div>
        ${briefingSections(trip)}
      </div>
    </div>`;
}

function coverageMoney(benefit, key) {
  const amount = benefit[key];
  if (!amount) return '';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: benefit.currency, currencyDisplay: 'code' }).format(Number(amount));
}

function policyTermsTable(policy) {
  const headings = ['Benefit', 'Status', 'Limit', 'Deductible', 'Terms and source'];
  const termValue = (benefit, key) => {
    const formatted = coverageMoney(benefit, key);
    if (!formatted) return '<span class="subtle">Not recorded</span>';
    const [currency, amount] = formatted.split(/\s+/, 2);
    return escape(currency) + ' <wbr><span class="policy-money-amount' + (amount.length > 11 ? ' policy-money-wide' : '')
      + '">' + escape(amount) + '</span>';
  };
  const cell = (index, content, className = '') => `<td role="cell" class="${className}">
    <span class="policy-mobile-label" aria-hidden="true">${headings[index]}</span>${content}</td>`;
  const notes = (benefit) => {
    const terms = [
      ['Conditions', benefit.conditions], ['Exclusions', benefit.exclusions],
      ['Claim requirements', benefit.requirements], ['Source', benefit.sourceReference],
    ].filter(([, value]) => value);
    const verification = benefit.verificationStatus === 'source_verified' ? 'Marked source-verified by you' : 'User-entered · unverified';
    return (terms.length ? '<dl class="policy-term-notes">' + terms.map(([label, value]) =>
      '<div><dt>' + label + '</dt><dd>' + escape(value) + '</dd></div>').join('') + '</dl>' : '')
      + '<p class="meta subtle">' + verification + '</p>';
  };
  return `<div class="table-wrap policy-terms-grid">
    <table class="policy-terms-table" role="table" aria-label="Coverage terms for ${escape(policy.policyName)}">
      <thead role="rowgroup"><tr role="row">${headings.map((heading) => '<th scope="col" role="columnheader">' + heading + '</th>').join('')}</tr></thead>
      <tbody role="rowgroup">${policy.benefits.map((benefit) => `<tr role="row">
        <th scope="row" role="rowheader">${escape(optionLabel(categories, benefit.category))}</th>
        ${cell(1, tag(optionLabel(statuses, benefit.coverageStatus), benefit.coverageStatus))}
        ${cell(2, termValue(benefit, 'limitAmount'), 'policy-term-number')}
        ${cell(3, termValue(benefit, 'deductibleAmount'), 'policy-term-number')}
        ${cell(4, notes(benefit), 'policy-details-cell')}
      </tr>`).join('')}</tbody>
    </table></div>`;
}

function renderPolicy(policy, sharedActions) {
  const effectiveDates = [policy.effectiveStart && ('From ' + dateFormat.format(new Date(policy.effectiveStart))),
    policy.effectiveEnd && ('Through ' + dateFormat.format(new Date(policy.effectiveEnd)))].filter(Boolean).join(' · ');
  return `<article class="card policy-card">
    <header>
      <h3>${escape(policy.policyName)}</h3>
      <p class="meta">${escape(policy.providerName)} · ${escape(optionLabel(policyTypes, policy.policyType))}</p>
      ${policy.policyNumber ? '<p class="meta">Policy number ' + escape(policy.policyNumber) + '</p>' : ''}
      ${effectiveDates ? '<p class="meta">' + escape(effectiveDates) + '</p>' : ''}
    </header>
    ${policy.benefits.length ? policyTermsTable(policy) : '<p class="meta">Coverage details are unknown. Edit this policy to add its terms.</p>'}
    <div class="policy-actions">
      ${btn('Edit', 'edit-policy', 'small', '', 'data-id="' + escape(policy.id) + '" aria-label="Edit ' + escape(policy.policyName) + '"')}
      ${sharedActions ? '<div class="section-actions">' + sharedActions + '</div>' : ''}
    </div>
  </article>`;
}

function policySection(trip, title) {
  const actions = btn('Add policy', 'new-policy', 'primary small', 'plus')
    + '<a class="button small" href="#coverage/' + escape(trip.id) + '">Compare coverage</a>';
  return `<section class="stack section" aria-labelledby="policies-title">
    <h2 id="policies-title">${title}</h2>
    ${trip.policies.length
      ? '<div class="policy-list">' + trip.policies.map((policy, index) =>
        renderPolicy(policy, index === trip.policies.length - 1 ? actions : '')).join('') + '</div>'
      : empty('shield', 'No policies yet', 'Keep travel insurance, card benefits, and health coverage for this trip here.', actions)}
  </section>`;
}

function comparison(trip) {
  if (!trip.policies.length) {
    return empty('compare', 'No coverage to compare yet', 'Review coverage categories and spot possible gaps once you have saved a policy.',
      btn('Add policy', 'new-policy', 'primary small', 'plus'));
  }
  const rows = categories.map(([category, label]) => {
    const policies = trip.policies.map((policy) => {
      const benefit = policy.benefits.find((item) => item.category === category);
      const mismatchedDates = (policy.effectiveStart && policy.effectiveStart > trip.startDate)
        || (policy.effectiveEnd && policy.effectiveEnd < trip.endDate);
      return { policyName: policy.policyName, benefit, mismatchedDates };
    });
    const sources = policies.filter(({ benefit, mismatchedDates }) => benefit?.coverageStatus === 'covered' && !mismatchedDates).length;
    const review = sources === 0 ? 'gap' : sources > 1 ? 'overlap' : 'single';
    const finding = review === 'gap' ? tag('Potential gap', 'gap') : review === 'overlap' ? tag('Overlap', 'overlap') : '';
    return { label, policies, review, finding };
  });
  const policyTerms = ({ benefit, mismatchedDates }) => {
    const status = benefit?.coverageStatus || 'unknown';
    const limit = benefit ? coverageMoney(benefit, 'limitAmount') : '';
    const notes = [benefit?.verificationStatus === 'user_entered' && 'Unverified',
      mismatchedDates && 'Check policy dates'].filter(Boolean).join(' · ');
    if (status === 'unknown' && !limit && !notes) {
      return '<span class="subtle" aria-hidden="true">–</span><span class="visually-hidden">Unknown</span>';
    }
    return '<span class="comparison-status comparison-' + status + '">' + escape(optionLabel(statuses, status)) + '</span>'
      + (limit ? '<strong class="comparison-limit">' + escape(limit) + '</strong>' : '')
      + (notes ? '<small class="comparison-notes">' + escape(notes) + '</small>' : '');
  };
  const filters = [['all', 'All'], ['gap', 'Potential gaps'], ['overlap', 'Overlaps']];
  return `<div class="stack">
    <div class="comparison-filters" role="group" aria-label="Filter coverage categories">
      ${filters.map(([key, label]) => {
        const count = key === 'all' ? rows.length : rows.filter(({ review }) => review === key).length;
        return btn(label + ' (' + count + ')', 'filter-comparison', 'small', '',
          'data-filter="' + key + '" aria-pressed="' + (key === 'all') + '"');
      }).join('')}
    </div>
    <p class="meta subtle" id="comparison-results" role="status" hidden>No categories match this filter.</p>
    <div class="table-wrap desktop-comparison" tabindex="0" role="region" aria-label="Coverage comparison table"><table>
      <thead><tr><th scope="col">Coverage category</th>${trip.policies.map((policy) => '<th scope="col">' + escape(policy.policyName) + '</th>').join('')}<th scope="col">Review</th></tr></thead>
      <tbody>${rows.map(({ label, policies, review, finding }) =>
        '<tr data-coverage-review="' + review + '"><th scope="row">' + escape(label) + '</th>'
        + policies.map((policy) => '<td>' + policyTerms(policy) + '</td>').join('')
        + '<td>' + (finding || '<span class="visually-hidden">One source</span>') + '</td></tr>').join('')}</tbody>
    </table></div>
    <div class="phone-comparison">${rows.map(({ label, policies, review, finding }) => `
      <details class="coverage-fold" data-coverage-review="${review}">
        <summary><strong>${escape(label)}</strong>${finding ? '<span class="comparison-finding">' + finding + '</span>' : '<span class="visually-hidden">One source</span>'}${icon('chevron')}</summary>
        <dl>${policies.map((policy) => '<div><dt>' + escape(policy.policyName) + '</dt><dd>' + policyTerms(policy) + '</dd></div>').join('')}</dl>
      </details>`).join('')}</div>
  </div>`;
}

function checklist(trip) {
  return `<section class="stack coverage-checklist" id="review" aria-labelledby="review-title">
    <h2 id="review-title" tabindex="-1">Coverage review checklist</h2>
    <div class="card checklist-card">
      ${trip.checklist.length ? '<div class="checklist">' + trip.checklist.map((item) => `<div class="check-row">
        <input type="checkbox" id="check-${escape(item.id)}" data-item="${escape(item.id)}" ${item.done ? 'checked' : ''}>
        <label for="check-${escape(item.id)}">${escape(item.text)}</label>
        ${btn('', 'remove-item', 'icon-button', 'trash', 'data-id="' + escape(item.id) + '" aria-label="Remove ' + escape(item.text) + '"')}
      </div>`).join('') + '</div>' : '<p class="subtle">Save any policy questions you want to confirm before departure.</p>'}
      <form class="checklist-form${trip.checklist.length ? '' : ' checklist-form-empty'}" id="checklist-form">
        <label>Review item<input name="item" maxlength="220" required placeholder="Confirm delay rules"></label>
        <div class="section-actions"><button class="button primary" type="submit">${icon('plus')}Add item</button></div>
      </form>
      <div class="error" role="alert" id="checklist-error"></div>
    </div>
  </section>`;
}

function renderCoverage(trip) {
  const id = escape(trip.id);
  main.innerHTML = contentPage('Trip coverage', `
    <div class="section-actions coverage-page-links coverage-jump">
      <a class="button small coverage-review-link" href="#coverage/${id}/review">Jump to checklist</a>
    </div>
    ${trip.policies.length ? '<p class="meta subtle coverage-guidance">A dash means coverage is unknown. Limits are shown per policy.</p>' : ''}
    <div class="section coverage-layout">
      <section class="stack coverage-comparison" aria-labelledby="comparison-title">
        <h2 id="comparison-title">Policy comparison</h2>
        ${comparison(trip)}
      </section>
      ${checklist(trip)}
    </div>
    <div class="section-actions coverage-policy-action">
      <a class="button small" href="#policies/${id}">View trip policies</a>
    </div>
    ${trip.policies.length ? '<p class="meta subtle coverage-footnote">Compare date ranges and policy terms with your providers before relying on a benefit.</p>' : ''}`, { trip });
}

function renderDecoder(trip) {
  main.innerHTML = contentPage('Policy terms', policySection(trip, 'Policies'));
}

function renderSettings() {
  main.innerHTML = contentPage('Settings', `
      <section class="card settings-card"><h2>Appearance</h2><label>Theme
        <select id="appearance">${options([['system', 'Follow this device'], ['light', 'Light'], ['dark', 'Dark']], workspace.appearance)}</select>
      </label></section>
      <section class="card settings-card"><h2>Stored on this device</h2>
        <p>Your trips and insurance details stay in this browser. Clearing browser data or switching devices can remove access to them. Keep a backup somewhere private.</p>
        <p id="storage-estimate" class="meta">Checking device storage…</p>
        <div class="actions">${btn('Export backup', 'export', 'primary')}${btn('Import backup', 'import')}${navigator.storage?.persist ? btn('Request persistent storage', 'persist') : ''}</div>
        <input type="file" accept=".json,.zip,application/json,application/zip" id="import-input" hidden>
      </section>
      <section class="card settings-card"><h2>Delete data</h2><p>Remove all trips, policies, incident files, claim records, and preferences from this browser.</p>
        ${btn('Delete all data', 'delete-all', 'danger')}</section>
    `, { narrow: true, trip: selectedTrip() });
  Promise.resolve(navigator.storage?.estimate?.()).then((estimate) => {
    const element = document.querySelector('#storage-estimate');
    if (!element) return;
    element.textContent = typeof estimate?.usage === 'number'
      ? 'Tripdox browser storage: approximately ' + Math.ceil(estimate.usage / 1024) + ' KB, including offline assets.'
      : 'This browser does not report a storage estimate.';
  }).catch(() => {
    const element = document.querySelector('#storage-estimate');
    if (element) element.textContent = 'The browser storage estimate is unavailable.';
  });
}

function render() {
  const [route, id, detail] = location.hash.slice(1).split('/');
  const view = route === 'trip' ? 'briefing' : route;
  const tripPage = ['briefing', 'coverage', 'policies'].includes(view) || tripToolPages.some(([key]) => key === view);
  const trip = tripPage ? (id ? tripWithId(id) : selectedTrip()) : undefined;
  const settingsTrip = view === 'settings' && id ? tripWithId(id) : undefined;
  const selection = trip || settingsTrip;
  if (selection) selectedTripId = selection.id;
  else if (!selectedTrip()) selectedTripId = undefined;
  const activeView = (trip || view === 'settings') ? view : 'home';
  const settingsLink = document.querySelector('[data-nav="settings"]');
  settingsLink.setAttribute('href', selectedTripId ? '#settings/' + selectedTripId : '#settings');
  if (activeView === 'settings') settingsLink.setAttribute('aria-current', 'page');
  else settingsLink.removeAttribute('aria-current');

  const brand = document.querySelector('.brand');
  if (activeView === 'home') brand.setAttribute('aria-current', 'page');
  else brand.removeAttribute('aria-current');

  main.setAttribute('aria-busy', 'false');
  setTheme();
  if (storageError) {
    main.dataset.view = 'storage-error';
    main.innerHTML = contentPage('Workspace unavailable',
      '<p class="subtle">Allow site storage in your browser and try opening your workspace again.</p>'
      + '<div class="section-actions">' + btn('Retry opening workspace', 'retry-read', 'primary') + '</div>',
      { narrow: true });
    if (activeView !== 'home') main.insertAdjacentHTML('beforeend', screenNavigation(activeView, trip, detail));
    return;
  }
  if (tripPage && !trip) history.replaceState(history.state, '', '#home');
  else if (trip && (!id || route !== view)) history.replaceState(history.state, '', '#' + view + '/' + trip.id + (detail ? '/' + detail : ''));
  main.dataset.view = activeView === 'briefing' ? 'phone-briefing' : activeView;
  if (activeView === 'briefing') renderTripBriefing(trip);
  else if (activeView === 'coverage') renderCoverage(trip);
  else if (activeView === 'policies') renderDecoder(trip);
  else if (activeView === 'settings') renderSettings();
  else if (activeView === 'planner') renderPlanner(trip);
  else if (activeView === 'help') renderDisruptionHelp(trip);
  else if (activeView === 'incidents') renderIncidents(trip, detail);
  else if (activeView === 'claims') renderClaims(trip, detail);
  else renderTrips();

  if (activeView !== 'home') main.insertAdjacentHTML('beforeend', screenNavigation(activeView, trip, detail));

  if (updateWaiting) {
    main.insertAdjacentHTML('afterbegin', '<div class="update-banner" role="status">An app update is ready. Close other Tripdox tabs and reopen when you finish editing.</div>');
  }
}

function field(label, name, value = '', attrs = '', type = 'text', width = '') {
  return '<label class="' + width + '">' + label + '<input type="' + type + '" name="' + name + '" value="' + escape(value) + '" ' + attrs + '></label>';
}
const selectField = (label, name, choices, value) => '<label>' + label + '<select name="' + name + '">' + options(choices, value) + '</select></label>';
const textarea = (label, name, value = '') => '<label class="wide">' + label + '<textarea name="' + name + '" maxlength="2000">' + escape(value) + '</textarea></label>';
const values = (form) => Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));

function openDialog(title, contents, onSubmit, { submitLabel = 'Save', onOpen, allowCopy = true, afterSave } = {}) {
  if (!dialog.open) editorTrigger = document.activeElement;
  dialog.innerHTML = `
    <div class="dialog-head"><h2 id="dialog-title">${escape(title)}</h2>
      ${btn('', 'cancel-dialog', 'icon-button', 'close', 'aria-label="Close dialog"')}</div>
    <form id="editor-form">${contents}
      <div class="error" id="editor-error" role="alert"></div>
      <div class="actions dialog-actions">
        ${allowCopy ? '<button class="button" id="copy-draft" type="button" hidden>Copy draft</button>' : ''}
        ${btn('Cancel', 'cancel-dialog')}
        <button class="button ${submitLabel.startsWith('Delete') ? 'danger' : 'primary'}" id="editor-submit" type="submit">${escape(submitLabel)}</button>
      </div>
    </form>`;
  const form = dialog.querySelector('form');
  const errorMessage = dialog.querySelector('#editor-error');
  const submit = dialog.querySelector('#editor-submit');
  const copy = dialog.querySelector('#copy-draft');
  if (copy) {
    copy.style.display = 'none';
    copy.addEventListener('click', async () => {
      const draft = values(form);
      const benefits = [...form.querySelectorAll('[data-benefit]')].map((row) => Object.fromEntries(
        [...row.querySelectorAll('[name]')].map((control) => [control.name.split('.').at(-1), control.value.trim()]),
      ));
      for (const key of Object.keys(draft)) if (key.startsWith('benefit.')) delete draft[key];
      const text = JSON.stringify(benefits.length ? { ...draft, benefits } : draft, null, 2);
      try {
        await navigator.clipboard.writeText(text);
        errorMessage.textContent = 'Draft copied. You can still retry saving.';
      } catch {
        let manual = form.querySelector('#manual-copy');
        if (!manual) {
          form.insertAdjacentHTML('beforeend', '<label>Draft for manual copy<textarea readonly id="manual-copy"></textarea></label>');
          manual = form.querySelector('#manual-copy');
        }
        manual.value = text;
        manual.select();
      }
    });
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (writing) return;
    writing = true;
    submit.disabled = true;
    errorMessage.textContent = '';
    try {
      const message = await onSubmit(form);
      closeDialog();
      afterSave?.();
      rerenderAfterAction();
      if (message) announce(message);
    } catch (error) {
      errorMessage.textContent = errorText(error);
      if (copy) {
        copy.hidden = false;
        copy.style.removeProperty('display');
      }
    } finally {
      writing = false;
      submit.disabled = false;
    }
  });
  onOpen?.(form);
  if (!dialog.open) dialog.showModal();
  (form.querySelector('input:not([type="hidden"]), select, textarea') || form.querySelector('[data-action="cancel-dialog"]'))?.focus();
}

function closeDialog() {
  dialog.close();
}

function rerenderAfterAction() {
  const trigger = editorTrigger;
  if (trigger?.isConnected && !dialog.open) trigger.focus();
  const anchor = document.activeElement;
  const action = anchor?.dataset.action;
  const id = anchor?.dataset.id;
  const selector = anchor?.id ? '#' + CSS.escape(anchor.id) : '';
  render();
  const replacement = selector ? document.querySelector(selector) : action && [...main.querySelectorAll('[data-action]')].find(
    (control) => control.dataset.action === action && control.dataset.id === id,
  );
  if (replacement) replacement.focus();
  else if (anchor !== document.body && !anchor?.isConnected) main.focus();
}

function errorText(error) {
  if (['QuotaExceededError', 'UnknownError', 'AbortError', 'InvalidStateError', 'NotAllowedError', 'SecurityError'].includes(error?.name)) {
    return 'Browser storage could not finish this change. Free up space or allow local storage, then try again.';
  }
  return error?.message || 'The change could not be saved. Try again.';
}

async function commit(change) {
  workspace = await updateWorkspace(change);
  refreshChannel?.postMessage('changed');
}

function tripEditor(trip) {
  const id = trip?.id || newId();
  openDialog(trip ? 'Edit trip' : 'New trip', `
    <div class="form-grid">
      ${field('Trip name', 'name', trip?.name, 'required maxlength="90"', 'text', 'wide')}
      ${field('Destination', 'destination', trip?.destination, 'required maxlength="120"', 'text', 'wide')}
      ${field('Start date', 'startDate', trip?.startDate, 'required', 'date')}
      ${field('End date', 'endDate', trip?.endDate, 'required', 'date')}
    </div>
    ${trip ? '<div class="section">' + btn('Delete trip', 'delete-trip', 'danger small', 'trash') + '</div>' : ''}`, async (form) => {
    const { name, destination, startDate, endDate } = values(form);
    if (!name || !destination) throw new Error('Enter a trip name and destination.');
    if (!isDate(startDate) || !isDate(endDate) || endDate < startDate) throw new Error('The end date must be on or after the start date.');
    await commit((state) => {
      if (trip) return applyTripChange(state, id, (record) => {
        if (record.updatedAt !== trip.updatedAt) throw new Error('This trip changed in another tab. Copy your draft, then reopen the editor.');
        Object.assign(record, { name, destination, startDate, endDate });
      });
      const now = stamp();
      state.trips.push({ id, name, destination, startDate, endDate, createdAt: now, updatedAt: now, policies: [], checklist: [], example: false });
      return state;
    });
    return trip ? 'Trip updated.' : 'Trip created.';
  }, { submitLabel: trip ? 'Save trip' : 'Create trip', afterSave: () => { boardFilter = 'all'; location.hash = '#briefing/' + id; } });
}

function benefitFields(benefit = {}) {
  const id = benefit.id || newId();
  const key = 'benefit.' + id + '.';
  const moneyRules = 'inputmode="decimal" pattern="[0-9]{1,10}([.][0-9]{1,2})?" maxlength="13"';
  return `<fieldset data-benefit="${id}"><legend>Coverage detail</legend><div class="form-grid">
    ${selectField('Category', key + 'category', categories, benefit.category)}
    ${selectField('Coverage status', key + 'coverageStatus', statuses, benefit.coverageStatus)}
    ${field('Limit amount', key + 'limitAmount', benefit.limitAmount, moneyRules)}
    ${field('Deductible amount', key + 'deductibleAmount', benefit.deductibleAmount, moneyRules)}
    ${field('Currency code', key + 'currency', benefit.currency || 'USD', 'required maxlength="3" pattern="[A-Za-z]{3}"')}
    ${selectField('Verification', key + 'verificationStatus', [['user_entered', 'User-entered'], ['source_verified', 'Checked against source']], benefit.verificationStatus)}
    ${textarea('Conditions', key + 'conditions', benefit.conditions)}
    ${textarea('Exclusions', key + 'exclusions', benefit.exclusions)}
    ${textarea('Claim requirements', key + 'requirements', benefit.requirements)}
    ${textarea('Source reference', key + 'sourceReference', benefit.sourceReference)}
  </div><div class="section">${btn('Remove coverage detail', 'remove-benefit', 'small')}</div></fieldset>`;
}

function policyEditor(trip, policy) {
  const id = policy?.id || newId();
  openDialog(policy ? 'Edit policy' : 'Add policy', `
    <div class="form-grid">
      ${field('Provider', 'providerName', policy?.providerName, 'required maxlength="120"')}
      ${field('Policy name', 'policyName', policy?.policyName, 'required maxlength="120"')}
      ${selectField('Policy type', 'policyType', policyTypes, policy?.policyType)}
      ${field('Policy number (optional)', 'policyNumber', policy?.policyNumber, 'maxlength="100"')}
      ${field('Effective from (optional)', 'effectiveStart', policy?.effectiveStart, '', 'date')}
      ${field('Effective through (optional)', 'effectiveEnd', policy?.effectiveEnd, '', 'date')}
    </div>
    <div id="benefit-fields">${policy?.benefits.map(benefitFields).join('') || ''}</div>
    <div class="section-actions">${btn('Add coverage detail', 'add-benefit', 'small', 'plus')}
      ${policy ? btn('Delete policy', 'delete-policy', 'small danger', 'trash', 'data-id="' + escape(id) + '"') : ''}</div>`, async (form) => {
    const data = values(form);
    const { providerName, policyName, policyType, policyNumber, effectiveStart, effectiveEnd } = data;
    if (!providerName || !policyName) throw new Error('Enter a provider and a policy name.');
    if ((effectiveStart && !isDate(effectiveStart)) || (effectiveEnd && !isDate(effectiveEnd))
      || (effectiveStart && effectiveEnd && effectiveEnd < effectiveStart)) throw new Error('Check the policy’s effective dates.');
    const benefits = [...form.querySelectorAll('[data-benefit]')].map((row) => {
      const benefitId = row.dataset.benefit;
      const prefix = 'benefit.' + benefitId + '.';
      const entry = Object.fromEntries(Object.entries(data).filter(([key]) => key.startsWith(prefix)).map(([key, value]) => [key.slice(prefix.length), value]));
      if (entry.verificationStatus === 'source_verified' && !entry.sourceReference) {
        throw new Error('Add a reference for details marked as checked against a source.');
      }
      return { ...entry, id: benefitId, currency: entry.currency.toUpperCase(), updatedAt: stamp() };
    });
    if (new Set(benefits.map(({ category }) => category)).size !== benefits.length) throw new Error('Use one coverage detail per category.');
    const now = stamp();
    await commit((state) => applyTripChange(state, trip.id, (record) => {
      const updated = { id, providerName, policyName, policyType, policyNumber, effectiveStart, effectiveEnd, createdAt: policy?.createdAt || now, updatedAt: now, benefits };
      if (!policy) {
        record.policies.push(updated);
        return;
      }
      const index = record.policies.findIndex((item) => item.id === id);
      if (index < 0 || record.policies[index].updatedAt !== policy.updatedAt) throw new Error('This policy changed in another tab. Copy your draft, then reopen the editor.');
      record.policies[index] = updated;
    }));
    return 'Policy saved.';
  }, { submitLabel: 'Save policy' });
}

function confirm(title, description, submitLabel, onSubmit, afterSave) {
  openDialog(title, '<p>' + escape(description) + '</p>', onSubmit, { submitLabel, allowCopy: false, afterSave });
}

function demoTrip() {
  const now = stamp();
  const detail = (category, coverageStatus, limitAmount, sourceReference, terms = {}) => ({
    id: newId(), category, coverageStatus, limitAmount, currency: 'USD', deductibleAmount: '',
    conditions: '', exclusions: '', requirements: '', sourceReference, verificationStatus: 'user_entered', updatedAt: now, ...terms,
  });
  const policy = (policyName, providerName, policyType, benefits) => ({
    id: newId(), policyName, providerName, policyType, policyNumber: '', effectiveStart: '',
    effectiveEnd: '', createdAt: now, updatedAt: now, benefits,
  });
  return {
    id: newId(), name: 'Lisbon getaway', destination: 'Lisbon, Portugal', startDate: '2027-05-10', endDate: '2027-05-17',
    createdAt: now, updatedAt: now, example: true,
    policies: [
      policy('Trip protection plan', 'Example Travel', 'travel', [
        detail('cancellation', 'covered', '2400', 'Example policy, page 4', { requirements: 'Keep booking confirmations and proof of cancellation.' }),
        detail('delay', 'covered', '500', 'Example policy, page 7', { conditions: 'Minimum delay of six hours.' }),
        detail('medical', 'covered', '25000', 'Example policy, page 10', { deductibleAmount: '250' }),
      ]),
      policy('Card travel benefits', 'Example Card', 'card', [
        detail('delay', 'covered', '300', 'Example card guide, page 9', { conditions: 'Trip must be purchased with the card.' }),
        detail('baggage-loss', 'covered', '1000', 'Example card guide, page 11'),
        detail('medical', 'excluded', '', 'Example card guide, page 15', { exclusions: 'Emergency medical expenses are excluded.' }),
      ]),
    ],
    checklist: [
      { id: newId(), text: 'Confirm how the travel delay policies coordinate', done: false },
      { id: newId(), text: 'Save the policy source references', done: true },
    ],
  };
}

async function actions(event) {
  const button = event.target.closest('[data-action]');
  if (!button || (writing && button.dataset.action !== 'cancel-dialog')) return;
  const trip = currentTrip();
  const id = button.dataset.id;
  switch (button.dataset.action) {
    case 'filter-comparison': {
      const filter = button.dataset.filter;
      for (const control of button.parentElement.querySelectorAll('button')) {
        control.setAttribute('aria-pressed', String(control === button));
      }
      let hasMatches = false;
      for (const row of main.querySelectorAll('[data-coverage-review]')) {
        row.hidden = filter !== 'all' && row.dataset.coverageReview !== filter;
        if (!row.hidden) hasMatches = true;
      }
      main.querySelector('#comparison-results').hidden = hasMatches;
      const table = main.querySelector('.desktop-comparison');
      table.hidden = !hasMatches;
      break;
    }
    case 'retry-read': await load(); break;
    case 'filter-board': {
      boardFilter = button.dataset.filter;
      renderTrips();
      main.querySelector('[aria-pressed="true"]')?.focus();
      break;
    }
    case 'screen-back':
      if (history.state?.travelShieldScreenIndex > 0) history.back();
      else {
        history.replaceState(history.state, '', button.dataset.fallback);
        render();
        (main.querySelector('h1') || main).focus({ preventScroll: true });
        window.scrollTo(0, 0);
      }
      break;
    case 'new-trip': tripEditor(); break;
    case 'edit-trip': if (trip) tripEditor(trip); break;
    case 'new-policy': if (trip) policyEditor(trip); break;
    case 'edit-policy': {
      const policy = trip?.policies.find((item) => item.id === id);
      if (policy) policyEditor(trip, policy);
      break;
    }
    case 'delete-trip':
      if (trip) confirm('Delete trip?', 'Delete “' + trip.name + '” and all of its policies, tools, and attachments from this browser?', 'Delete trip', async () => {
        await commit((state) => ({ ...state, trips: state.trips.filter((record) => record.id !== trip.id) }));
        return 'Trip deleted.';
      }, () => { location.hash = '#home'; });
      break;
    case 'delete-policy':
      if (trip) confirm('Delete policy?', 'Delete this policy and its coverage details from the trip?', 'Delete policy', async () => {
        await commit((state) => applyTripChange(state, trip.id, (record) => {
          check(!record.tools.claims.some((claim) => claim.policyId === id),
            'This policy belongs to a claim. Change or remove that claim first.');
          record.policies = record.policies.filter((policy) => policy.id !== id);
        }));
        return 'Policy deleted.';
      });
      break;
    case 'add-benefit': {
      const benefits = dialog.querySelector('#benefit-fields');
      const taken = [...benefits.querySelectorAll('select[name$=".category"]')].map((select) => select.value);
      const available = categories.find(([key]) => !taken.includes(key));
      if (!available) {
        dialog.querySelector('#editor-error').textContent = 'All coverage categories are already in use.';
        break;
      }
      benefits.insertAdjacentHTML('beforeend', benefitFields({ category: available[0] }));
      benefits.lastElementChild.querySelector('select').focus();
      break;
    }
    case 'remove-benefit':
      button.closest('[data-benefit]').remove();
      dialog.querySelector('[data-action="add-benefit"]').focus();
      break;
    case 'cancel-dialog': if (!writing) closeDialog(); break;
    case 'example': {
      boardFilter = 'all';
      writing = true;
      button.disabled = true;
      const example = demoTrip();
      try {
        await commit((state) => {
          if (!state.trips.some((item) => item.example)) state.trips.push(example);
          return state;
        });
        location.hash = '#briefing/' + workspace.trips.find((item) => item.example).id;
      } finally {
        writing = false;
        button.disabled = false;
      }
      break;
    }
    case 'remove-item': await changeChecklist((record) => {
      record.checklist = record.checklist.filter((item) => item.id !== id);
    }); break;
    case 'export': {
      button.disabled = true;
      try {
        const current = await readWorkspace();
        const payload = await serialize(current);
        const hasAttachments = !allEvidence(current).next().done;
        const file = hasAttachments ? makeZip([{ name: workspaceBackupEntry, data: payload }])
          : new Blob([payload], { type: 'application/json' });
        downloadLocalFile(file, 'Tripdox-' + stamp().slice(0, 10) + (hasAttachments ? '.zip' : '.json'));
        announce('Backup downloaded.');
      } finally {
        button.disabled = false;
      }
      break;
    }
    case 'import': document.querySelector('#import-input').click(); break;
    case 'persist': {
      const granted = await navigator.storage.persist();
      announce(granted ? 'Persistent storage is enabled for this browser.' : 'The browser did not grant persistent storage. You can export a backup anytime.');
      break;
    }
    case 'delete-all':
      confirm('Delete all local data?', 'This removes all trips, policies, incident files, claim records, and preferences from this browser. Export a backup first if you want to keep a copy.', 'Delete all data', async () => {
        await commit(emptyWorkspace);
        boardFilter = 'all';
        return 'All personal data was removed from this browser.';
      });
      break;
    default:
      if (trip) await handleTravelToolAction(button, trip);
  }
}

async function changeChecklist(change) {
  const trip = currentTrip();
  if (!trip) return;
  try {
    await commit((state) => applyTripChange(state, trip.id, change));
    rerenderAfterAction();
  } catch (error) {
    const message = document.querySelector('#checklist-error');
    if (message) message.textContent = errorText(error);
    else announce(errorText(error));
    throw error;
  }
}

async function onChange(event) {
  const control = event.target;
  if (control.id === 'appearance') {
    try {
      await commit((state) => ({ ...state, appearance: control.value }));
      setTheme();
      announce('Appearance saved.');
    } catch (error) {
      control.value = workspace.appearance;
      throw error;
    }
  } else if (control.id === 'import-input' && control.files[0]) {
    const file = control.files[0];
    control.value = '';
    const backup = await validateImport(file);
    confirm('Import backup?', 'Restore ' + plural(backup.trips.length, 'trip') + ' from this backup? Existing trips are kept and identical trips are skipped.', 'Import backup', async () => {
      await commit((state) => mergeBackup(state, backup));
      return 'Backup imported.';
    });
  } else if (control.dataset.item) {
    const done = control.checked;
    try {
      await changeChecklist((record) => {
        const item = record.checklist.find((entry) => entry.id === control.dataset.item);
        if (!item) throw new Error('This item was removed in another tab.');
        item.done = done;
      });
    } catch {
      control.checked = !done;
    }
  }
}

async function load() {
  try {
    workspace = await readWorkspace();
    storageError = undefined;
  } catch (error) {
    storageError = error;
  }
  render();
}

document.addEventListener('click', (event) => { actions(event).catch((error) => announce(errorText(error))); });
main.addEventListener('change', (event) => { onChange(event).catch((error) => announce(errorText(error))); });
main.addEventListener('submit', (event) => {
  if (event.target.id !== 'checklist-form') return;
  event.preventDefault();
  const form = event.target;
  const text = values(form).item;
  if (!text || form.querySelector('button').disabled) return;
  const button = form.querySelector('button');
  button.disabled = true;
  changeChecklist((record) => {
    record.checklist.push({ id: newId(), text, done: false });
  }).then(() => document.querySelector('#checklist-form input')?.focus()).catch(() => {
    button.disabled = false;
  });
});
dialog.addEventListener('cancel', (event) => { if (writing) event.preventDefault(); });
dialog.addEventListener('close', () => {
  if (refreshPending) {
    refreshPending = false;
    load();
  }
});
const itineraryHash = (hash) => ['', '#home', '#trips'].includes(hash);

document.querySelector('.skip').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
});

main.addEventListener('click', (event) => {
  const route = event.target.closest('.brief-route');
  if (route && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    itineraryScroll = window.scrollY;
  }
});

// Only entries marked by this document count toward in-app Back.
let screenIndex = history.state?.travelShieldScreenIndex ?? 0;
history.replaceState({ ...history.state, travelShieldScreenIndex: screenIndex }, '');
window.addEventListener('popstate', () => {
  if (Number.isSafeInteger(history.state?.travelShieldScreenIndex)) screenIndex = history.state.travelShieldScreenIndex;
});
window.addEventListener('hashchange', (event) => {
  const prior = new URL(event.oldURL).hash;
  if (Number.isSafeInteger(history.state?.travelShieldScreenIndex)) screenIndex = history.state.travelShieldScreenIndex;
  else {
    screenIndex += 1;
    history.replaceState({ ...history.state, travelShieldScreenIndex: screenIndex }, '');
  }
  render();
  if (location.hash.endsWith('/review') && document.querySelector('#review-title')) {
    document.querySelector('#review-title').focus({ preventScroll: true });
    document.querySelector('#review').scrollIntoView({ block: 'start' });

  } else if (main.dataset.view === 'phone-briefing') {
    document.querySelector('#phone-brief-title').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  } else if (itineraryHash(location.hash) && prior.startsWith('#briefing/')) {
    const route = [...main.querySelectorAll('.brief-route')].find((item) => item.dataset.id === prior.split('/')[1]);
    (route || main).focus({ preventScroll: true });
    requestAnimationFrame(() => window.scrollTo(0, itineraryScroll));
  } else {
    (main.querySelector('h1') || main).focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
});
systemTheme.addEventListener('change', setTheme);
refreshChannel?.addEventListener('message', () => {
  if (dialog.open) refreshPending = true;
  else load();
});

load();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then((registration) => {
    const markUpdate = () => {
      updateWaiting = true;
      if (!dialog.open && !main.querySelector('.update-banner')) {
        main.insertAdjacentHTML('afterbegin', '<div class="update-banner" role="status">An app update is ready. Close other Tripdox tabs and reopen when you finish editing.</div>');
      }
    };
    if (registration.waiting) markUpdate();
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) markUpdate();
      });
    });
  }).catch(() => {
    announce('Offline startup is unavailable. Your saved data is still stored locally.');
  });
}
