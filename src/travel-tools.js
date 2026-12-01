const tripToolPages = [
  ['planner', 'Trip Planner', 'calendar', 'Costs, risks, and backup plans'],
  ['help', 'Disruption Help', 'shield', 'Offline guides and assistance contacts'],
  ['incidents', 'Incident Log', 'list', 'Timeline, expenses, and receipts'],
  ['claims', 'Claims', 'case', 'Documents, status, and export'],
];

function briefingSections(trip) {
  const id = escape(trip.id);
  const reviewed = trip.checklist.filter((item) => item.done).length;
  const tool = (key) => {
    const [route, label, glyph, description] = tripToolPages.find(([item]) => item === key);
    return [route + '/' + id, label, glyph, description];
  };
  const groups = [
    ['prepare-title', 'Before you travel', [
      tool('planner'),
      ['policies/' + id, 'Policy terms', 'shield', policyCount(trip) + ' saved'],
      ['coverage/' + id, 'Coverage and checklist', 'compare',
        trip.checklist.length ? reviewed + ' of ' + trip.checklist.length + ' checklist items done' : 'Gaps, limits, and questions'],
    ]],
    ['respond-title', 'During a disruption', [tool('help'), tool('incidents')]],
    ['recover-title', 'After a disruption', [tool('claims')]],
  ];
  return groups.map(([groupId, title, links]) => `<section class="stack briefing-phase" aria-labelledby="${groupId}">
      <h2 id="${groupId}">${title}</h2>
      <div class="briefing-tools">${links.map(([route, label, glyph, description]) =>
        `<a class="briefing-tool" href="#${route}">${icon(glyph)}<div><strong>${label}</strong><span>${escape(description)}</span></div>${icon('chevron')}</a>`).join('')}</div>
    </section>`).join('');
}

function toolScreen(trip, route, body) {
  const title = tripToolPages.find(([key]) => key === route)[1];
  main.innerHTML = contentPage(title, body, { trip });
}

function toolButton(label, action, { id, parent, extra = '', style = '', glyph = '' } = {}) {
  const attributes = (id ? 'data-id="' + escape(id) + '" ' : '')
    + (parent ? 'data-parent="' + escape(parent) + '" ' : '') + extra;
  return btn(label, action, style, glyph, attributes);
}

function toolAdd(label, action, parent) {
  return toolButton(label, action, { parent, style: 'primary small', glyph: 'plus' });
}

function toolSection(id, title, body, actions = '', emptyCopy = '') {
  const isEmpty = !body && emptyCopy;
  return `<section class="stack tool-section" aria-labelledby="${id}">
    <h2 id="${id}">${title}</h2>
    <div class="tool-panel">${isEmpty ? toolsBlank(emptyCopy) + emptyActions(actions) : body}</div>
    ${actions && !isEmpty ? '<div class="section-actions">' + actions + '</div>' : ''}
  </section>`;
}

function recordRow(title, information, actions = '') {
  return `<article class="tool-record"><div class="tool-record-content">
    ${title ? '<h3>' + escape(title) + '</h3>' : ''}${information}</div>${actions ? '<div class="tools-row-actions">' + actions + '</div>' : ''}</article>`;
}

const toolLine = (value) => value ? '<p class="meta subtle">' + escape(value) + '</p>' : '';
const toolNotes = (value) => value ? '<p class="meta tool-notes">' + escape(value) + '</p>' : '';
const toolsBlank = (label) => '<p class="tool-blank subtle">' + escape(label) + '</p>';
const toolEdit = (action, record, parent) => toolButton('Edit', action, { id: record.id, parent, style: 'small' });
const toolRemove = (action, record, parent) => toolButton('Remove', action, { id: record.id, parent, style: 'small danger' });
const labelOf = (list, key) => optionLabel(list, key);

function toolMoney(amount, currency) {
  const minor = typeof amount === 'bigint' ? amount : cents(amount);
  return currency + ' ' + (minor / 100n).toLocaleString('en-US') + '.' + String(minor % 100n).padStart(2, '0');
}

function toolTotals(records) {
  const totals = new Map();
  for (const entry of records) totals.set(entry.currency, (totals.get(entry.currency) || 0n) + cents(entry.amount));
  return [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([currency, amount]) => toolMoney(amount, currency)).join(' · ');
}

const displayDay = (value) => dateFormat.format(new Date(value));
const displayMoment = (value) => displayDay(value.slice(0, 10)) + ' · ' + value.slice(11);

function renderPlanner(trip) {
  const { budget, scenarios, contingency } = trip.tools;
  const budgetRows = budget.map((item) => recordRow(item.label, toolLine(toolMoney(item.amount, item.currency)),
    toolEdit('budget-editor', item) + toolRemove('budget-remove', item))).join('');
  const scenarioRows = scenarios.map((item) => recordRow(labelOf(scenarioTypes, item.kind),
    '<p class="tool-amount">' + escape(toolMoney(item.amount, item.currency)) + ' estimated gross loss</p>'
      + toolLine('At-risk costs ' + toolMoney(item.atRisk, item.currency)
        + ' · Additional costs ' + toolMoney(item.additional, item.currency)
        + ' · Expected refunds ' + toolMoney(item.refunds, item.currency))
      + toolNotes(item.assumptions) + scenarioPolicyTerms(trip, item),
    toolEdit('scenario-editor', item) + toolRemove('scenario-remove', item))).join('');
  const planRows = contingency.map((item) => recordRow(item.label, toolNotes(item.steps),
    toolEdit('plan-editor', item) + toolRemove('plan-remove', item))).join('');
  toolScreen(trip, 'planner', `
    ${toolSection('budget-title', 'Trip budget', (budget.length ? '<p class="tool-summary">Total estimated costs · ' + escape(toolTotals(budget)) + '</p>' : '') + budgetRows,
      toolAdd('Add cost', 'budget-editor'), 'No prepaid or estimated costs recorded.')}
    ${toolSection('scenarios-title', 'Planning scenarios', scenarioRows,
      toolAdd('Add scenario', 'scenario-editor'), 'Estimate what a change or disruption could cost.')}
    ${toolSection('plan-title', 'Contingency plans', planRows,
      toolAdd('Add plan', 'plan-editor'), 'Save a backup plan to refer to during the trip.')}`);
}

function scenarioPolicyTerms(trip, item) {
  const possible = new Set(item.kind === 'baggage-loss' ? ['baggage-loss', 'baggage-delay'] : [item.kind]);
  const matches = trip.policies.flatMap((policy) => policy.benefits.filter((benefit) =>
    possible.has(benefit.category) && benefit.coverageStatus === 'covered')
    .map((benefit) => {
      const dateCheck = (policy.effectiveStart && policy.effectiveStart > trip.startDate) || (policy.effectiveEnd && policy.effectiveEnd < trip.endDate);
      const terms = [benefit.limitAmount && 'Limit ' + coverageMoney(benefit, 'limitAmount'),
        benefit.deductibleAmount && 'Deductible ' + coverageMoney(benefit, 'deductibleAmount'),
        dateCheck && 'Check policy dates', benefit.currency !== item.currency && 'Different currency',
        benefit.verificationStatus === 'user_entered' && 'Unverified'].filter(Boolean).join(' · ');
      return '<li><strong>' + escape(policy.policyName) + '</strong> · ' + escape(labelOf(categories, benefit.category))
        + (terms ? '<br>' + escape(terms) : '') + '</li>';
    }));
  return '<details class="scenario-terms"><summary>Recorded policy terms</summary>'
    + (matches.length ? '<ul>' + matches.join('') + '</ul>' : toolsBlank('No relevant covered benefits are recorded for this trip.'))
    + '<p class="meta subtle">Gross loss is an estimate before insurance, based on your costs and expected refunds. The policy limits are listed separately.</p></details>';
}

const offlineGuides = [
  ['delay', ['Ask the transport provider for an update and available alternatives.', 'Save notifications and note the cause and duration if the provider confirms them.', 'Keep itemized receipts and ask your insurer what documents it needs.']],
  ['cancellation', ['Contact the booking provider about available rebooking and refund options.', 'Save confirmations and document which prepaid costs have already been refunded.', 'Record the event and check the relevant policy requirements.']],
  ['baggage-loss', ['Report the missing bag to the airline promptly and ask for the report reference.', 'Keep the bag tag, itinerary, and any updates about delivery.', 'Save receipts for necessary replacement purchases and document when the bag arrived.']],
  ['medical', ['If you need urgent assistance, contact local emergency services.', 'Once you can do so, contact your insurer’s assistance line or ask a companion to help.', 'Keep the provider’s paperwork and itemized invoices for your records.']],
];

function renderDisruptionHelp(trip) {
  const contacts = trip.tools.contacts.map((item) => {
    const phone = item.method === 'phone' && /^\+?[0-9().\-\s]+$/.test(item.value) && /[0-9]/.test(item.value);
    const target = phone ? '<a href="tel:' + escape(item.value.replace(/[^+0-9]/g, '')) + '">' + escape(item.value) + '</a>' : escape(item.value);
    return recordRow(item.label, '<p>' + target + '</p>' + toolLine(labelOf(contactMethods, item.method)) + toolNotes(item.notes),
      toolEdit('contact-editor', item) + toolRemove('contact-remove', item));
  }).join('');
  const guides = offlineGuides.map(([kind, steps]) => `<details class="disruption-guide">
    <summary>${labelOf(incidentTypes, kind)}${icon('chevron')}</summary>
    <ol>${steps.map((step) => '<li>' + escape(step) + '</li>').join('')}</ol>
    <div class="guide-action">${toolButton('Log this incident', 'incident-editor', {
      extra: 'data-kind="' + kind + '"', style: 'small', glyph: 'plus',
    })}</div></details>`).join('');
  toolScreen(trip, 'help', `
    ${toolSection('contacts-title', 'Saved assistance contacts', contacts,
      toolAdd('Add contact', 'contact-editor'), 'Keep your insurer’s assistance line and other important numbers available offline.')}
    ${toolSection('disruption-title', 'Offline action guides', guides)}
    <div class="section-actions"><a class="button" href="#incidents/${escape(trip.id)}">Open Incident Log</a></div>`);
}

function toolField(label, name, value, attrs, type) {
  return field(label, name, value || '', attrs, type);
}
const labelField = (label, name, value) => toolField(label, name, value, 'required maxlength="120"');
const moneyField = (label, name, value, mandatory = true) =>
  toolField(label, name, value, (mandatory ? 'required ' : '') + 'inputmode="decimal" pattern="[0-9]{1,10}([.][0-9]{1,2})?" maxlength="13"');
const moneyFields = (item, label = 'Amount', mandatory = true) =>
  moneyField(label, 'amount', item.amount, mandatory) + toolField('Currency code', 'currency', item.currency || 'USD', 'required maxlength="3" pattern="[A-Za-z]{3}"');

function toolCollection(trip, kind, parentId) {
  if (parentId) {
    const parentKind = kind === 'requirements' ? 'claims' : 'incidents';
    const parent = trip.tools[parentKind].find((item) => item.id === parentId);
    check(parent, 'This record was removed in another window.');
    return parent[kind];
  }
  return trip.tools[kind];
}

// Every record edit uses the latest workspace in one transaction.
async function saveToolRecord(trip, kind, parent, record, data) {
  const id = record?.id || newId();
  await commit((state) => applyTripChange(state, trip.id, (current) => {
    const items = toolCollection(current, kind, parent);
    if (!record) items.push({ id, ...data });
    else {
      const index = items.findIndex((item) => item.id === record.id);
      check(index >= 0, 'This record was removed in another window.');
      const stored = items[index];
      for (const key of Object.keys(data)) {
        check(JSON.stringify(stored[key]) === JSON.stringify(record[key]), 'This record changed in another window. Reopen it before saving.');
      }
      items[index] = { ...stored, ...data };
    }
  }));
  return id;
}

function editToolRecord(trip, kind, label, record, parent, fields, transform, afterSave) {
  let savedId;
  openDialog((record ? 'Edit ' : 'Add ') + label, '<div class="form-grid">' + fields + '</div>', async (form) => {
    const data = transform(values(form));
    if (data.currency) data.currency = data.currency.toUpperCase();
    savedId = await saveToolRecord(trip, kind, parent, record, data);
    return 'Saved.';
  }, { afterSave: () => afterSave?.(savedId) });
}

function confirmToolRemoval(trip, kind, label, id, parent) {
  const linked = ['expenses', 'evidence'].includes(kind);
  confirm('Remove ' + label + '?', linked
    ? 'This also removes the item from any claim packages that include it.'
    : 'Remove this ' + label + ' from the trip?', 'Remove', async () => {
    await commit((state) => applyTripChange(state, trip.id, (current) => {
      if (kind === 'incidents') check(!current.tools.claims.some((claim) => claim.incidentId === id),
        'This incident belongs to a claim. Change or remove that claim first.');
      const items = toolCollection(current, kind, parent);
      const index = items.findIndex((entry) => entry.id === id);
      check(index >= 0, 'This record was already removed.');
      items.splice(index, 1);
      if (linked) {
        const key = kind === 'expenses' ? 'expenseIds' : 'evidenceIds';
        for (const claim of current.tools.claims.filter((item) => item.incidentId === parent)) {
          claim[key] = claim[key].filter((item) => item !== id);
        }
      }
    }));
    return 'Removed.';
  }, kind === 'incidents' || kind === 'claims' ? () => {
    location.hash = '#' + kind + '/' + trip.id;
  } : undefined);
}

function renderIncidents(trip, id) {
  const incident = trip.tools.incidents.find((item) => item.id === id);
  if (incident) {
    renderIncident(trip, incident);
    return;
  }
  const incidents = [...trip.tools.incidents].sort((a, b) => b.when.localeCompare(a.when));
  toolScreen(trip, 'incidents', toolSection('incident-list', 'Recorded incidents',
    incidents.map((item) => recordRow(item.title,
      toolLine(labelOf(incidentTypes, item.kind) + ' · ' + displayMoment(item.when))
        + '<div>' + tag(labelOf(incidentStatuses, item.status), item.status === 'resolved' ? 'covered' : 'gap') + '</div>'
        + toolLine(plural(item.expenses.length, 'expense') + ' · ' + plural(item.evidence.length, 'attachment')),
      '<a class="button small" href="#incidents/' + escape(trip.id) + '/' + escape(item.id) + '">Open incident</a>')).join(''),
    toolAdd('Log incident', 'incident-editor'), 'No incidents recorded for this trip.'));
}

function renderIncident(trip, incident) {
  const timeline = [...incident.events].sort((a, b) => a.when.localeCompare(b.when)).map((event) =>
    recordRow(displayMoment(event.when), toolNotes(event.text),
      toolEdit('event-editor', event, incident.id) + toolRemove('event-remove', event, incident.id))).join('');
  const expenses = [...incident.expenses].sort((a, b) => a.date.localeCompare(b.date)).map((item) =>
    recordRow(item.label, toolLine(displayDay(item.date) + ' · ' + toolMoney(item.amount, item.currency)) + toolNotes(item.notes),
      toolEdit('expense-editor', item, incident.id) + toolRemove('expense-remove', item, incident.id))).join('');
  const evidence = incident.evidence.map((item) => recordRow(item.name,
    toolLine(Math.max(1, Math.ceil(item.size / 1024)) + ' KB · ' + displayDay(item.addedAt.slice(0, 10))),
    (item.type.startsWith('image/') ? toolButton('Preview', 'evidence-preview', { id: item.id, parent: incident.id, style: 'small' }) : '')
      + toolButton('Download', 'evidence-download', { id: item.id, parent: incident.id, style: 'small' })
      + toolRemove('evidence-remove', item, incident.id))).join('');
  toolScreen(trip, 'incidents', `
    <div class="tools-detail-controls"><a class="text-button" href="#incidents/${escape(trip.id)}">${icon('chevron')} All incidents</a></div>
    ${toolSection('incident-title', escape(incident.title),
      recordRow(labelOf(incidentTypes, incident.kind), toolLine(displayMoment(incident.when))
        + '<div>' + tag(labelOf(incidentStatuses, incident.status), incident.status === 'resolved' ? 'covered' : 'gap') + '</div>'
        + toolNotes(incident.notes), toolEdit('incident-editor', incident) + toolRemove('incident-remove', incident)))}
    ${toolSection('timeline-title', 'Incident timeline', timeline,
      toolAdd('Add event', 'event-editor', incident.id), 'Keep track of carrier updates, report numbers, and resolutions.')}
    ${toolSection('expenses-title', 'Incident expenses',
      (incident.expenses.length ? '<p class="tool-summary">Recorded expenses · ' + escape(toolTotals(incident.expenses)) + '</p>' : '') + expenses,
      toolAdd('Add expense', 'expense-editor', incident.id), 'No expenses recorded.')}
    ${toolSection('evidence-title', 'Receipts and evidence', evidence,
      toolAdd('Attach file', 'evidence-editor', incident.id), 'No receipts or evidence attached.')}
    <div class="section-actions">
      ${trip.policies.length
        ? toolButton('Start a claim', 'claim-editor', { extra: 'data-incident="' + escape(incident.id) + '"', style: 'primary' })
        : '<a class="button" href="#policies/' + escape(trip.id) + '">Add a policy to start a claim</a>'}
      <a class="button" href="#claims/${escape(trip.id)}">Open Claims</a>
    </div>`);
}

function evidenceEditor(trip, incidentId) {
  openDialog('Attach receipt or evidence', `<label>File
    <input type="file" name="evidence" accept="image/png,image/jpeg,image/webp,application/pdf" required></label>
    <p class="meta subtle">PDF, JPEG, PNG, or WebP. Up to 20 MB per file and 40 MB total attachments.</p>`, async (form) => {
    const evidence = await createEvidence(form.elements.evidence.files[0]);
    await commit((state) => applyTripChange(state, trip.id, (current) => {
      toolCollection(current, 'evidence', incidentId).push(evidence);
    }));
    return 'Attachment saved.';
  }, { allowCopy: false, submitLabel: 'Attach file' });
}

function downloadLocalFile(data, name) {
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function evidenceAction(action, trip, incidentId, evidenceId) {
  const item = toolCollection(trip, 'evidence', incidentId).find((entry) => entry.id === evidenceId);
  check(item, 'This attachment is no longer available.');
  await checkedEvidenceBytes(item);
  if (action === 'evidence-preview' && item.type.startsWith('image/')) {
    const url = URL.createObjectURL(item.data);
    openDialog(item.name, '<img class="tool-evidence-preview" alt="Attached evidence" src="' + escape(url) + '">', async () => '',
      { allowCopy: false, submitLabel: 'Done' });
    dialog.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
  } else downloadLocalFile(item.data, evidenceFilename(item.name, item.type));
}

function renderClaims(trip, id) {
  const claim = trip.tools.claims.find((item) => item.id === id);
  if (claim) {
    renderClaim(trip, claim);
    return;
  }
  const hasSources = trip.tools.incidents.length && trip.policies.length;
  const missingSources = [!trip.tools.incidents.length && 'an incident', !trip.policies.length && 'a policy'].filter(Boolean).join(' and ');
  const key = escape(trip.id);
  const prerequisites = !hasSources ? `
    ${!trip.tools.incidents.length ? '<a class="button small" href="#incidents/' + key + '">Open Incident Log</a>' : ''}
    ${!trip.policies.length ? '<a class="button small" href="#policies/' + key + '">Open policies</a>' : ''}
  ` : toolAdd('Add claim', 'claim-editor');
  toolScreen(trip, 'claims', toolSection('claims-title', 'Trip claims',
    trip.tools.claims.map((item) => {
      const related = trip.tools.incidents.find((record) => record.id === item.incidentId);
      return recordRow(item.title, toolLine(related?.title) + '<div>' + claimStatusTag(item.status) + '</div>',
        '<a class="button small" href="#claims/' + key + '/' + escape(item.id) + '">Open claim</a>');
    }).join(''), prerequisites, hasSources ? 'No claims recorded for this trip.' : 'To start a claim, save ' + missingSources + ' for this trip.'));
}

function claimStatusTag(status) {
  const style = status === 'denied' ? 'excluded' : ['approved', 'closed'].includes(status) ? 'covered' : status === 'draft' ? 'unknown' : 'overlap';
  return tag(labelOf(claimStatuses, status), style);
}

function renderClaim(trip, claim) {
  const incident = trip.tools.incidents.find((item) => item.id === claim.incidentId);
  const policy = trip.policies.find((item) => item.id === claim.policyId);
  const requirements = claim.requirements.map((item) =>
    recordRow(item.text, (item.source ? toolLine('Source · ' + item.source) : '') + '<div>' + tag(item.done ? 'Done' : 'To do', item.done ? 'covered' : 'unknown') + '</div>',
      toolButton(item.done ? 'Reopen' : 'Mark done', 'requirement-toggle', { id: item.id, parent: claim.id, style: 'small' })
        + toolEdit('requirement-editor', item, claim.id) + toolRemove('requirement-remove', item, claim.id))).join('');
  const selectedExpenses = incident.expenses.filter((item) => claim.expenseIds.includes(item.id));
  const selectedEvidence = incident.evidence.filter((item) => claim.evidenceIds.includes(item.id));
  const key = escape(trip.id);
  const linked = (rows, content, blank) => rows.length ? '<ul class="tool-bullets">' + rows.map((item) =>
    '<li>' + escape(content(item)) + '</li>').join('') + '</ul>' : toolsBlank(blank);
  toolScreen(trip, 'claims', `
    <div class="tools-detail-controls"><a class="text-button" href="#claims/${key}">${icon('chevron')} All claims</a></div>
    ${toolSection('claim-title', escape(claim.title),
      recordRow('', '<div>' + claimStatusTag(claim.status) + '</div>'
        + '<p class="meta"><a href="#incidents/' + key + '/' + escape(incident.id) + '">' + escape(incident.title) + '</a> · ' + escape(policy.policyName) + '</p>'
        + toolLine(claim.date ? 'Submitted ' + displayDay(claim.date) : '')
        + toolLine(claim.claimed ? 'Claimed · ' + toolMoney(claim.claimed, claim.currency) : '')
        + toolLine(claim.reimbursed ? 'Reimbursed · ' + toolMoney(claim.reimbursed, claim.currency) : '') + toolNotes(claim.notes),
      toolEdit('claim-editor', claim) + toolRemove('claim-remove', claim)))}
    ${toolSection('requirements-title', 'Document checklist', requirements,
      toolAdd('Add requirement', 'requirement-editor', claim.id), 'No document requirements recorded.')}
    ${toolSection('claim-package-title', 'Claim package',
      '<div class="claim-package-contents"><div><h3>Selected expenses</h3>'
        + linked(selectedExpenses, (item) => item.label + ' · ' + toolMoney(item.amount, item.currency), 'No expenses selected.')
        + '</div><div><h3>Selected files</h3>'
        + linked(selectedEvidence, (item) => item.name, 'No files selected.')
        + '</div></div>',
      toolButton('Edit package selection', 'claim-editor', { id: claim.id, style: 'small' })
        + toolButton('Download claim ZIP', 'claim-download', { id: claim.id, style: 'primary small' }))}`);
}

function claimEditor(trip, claim, incidentId) {
  check(trip.tools.incidents.length && trip.policies.length, 'Save an incident and a policy before starting a claim.');
  const item = claim || {};
  let savedId;
  openDialog(claim ? 'Edit claim' : 'Add claim', `<div class="form-grid">
    ${labelField('Claim title', 'title', item.title)}
    ${selectField('Status', 'status', claimStatuses, item.status)}
    ${selectField('Incident', 'incidentId', trip.tools.incidents.map((entry) => [entry.id, entry.title]), item.incidentId || incidentId)}
    ${selectField('Policy', 'policyId', trip.policies.map((entry) => [entry.id, entry.policyName]), item.policyId)}
    ${toolField('Submission date', 'date', item.date, '', 'date')}
    ${toolField('Currency code', 'currency', item.currency || 'USD', 'required maxlength="3" pattern="[A-Za-z]{3}"')}
    ${moneyField('Amount claimed', 'claimed', item.claimed, false)}
    ${moneyField('Amount reimbursed', 'reimbursed', item.reimbursed, false)}
    ${textarea('Claim notes', 'notes', item.notes)}
  </div>
  <fieldset><legend>Include in claim package</legend><div id="claim-links"></div></fieldset>`, async (form) => {
    const data = values(form);
    const links = (name) => Array.from(form.querySelectorAll('[name^="' + name + '."]:checked'), (control) => control.value);
    const { title, status, incidentId, policyId, date, currency, claimed, reimbursed, notes } = data;
    savedId = await saveToolRecord(trip, 'claims', undefined, claim, {
      title, status, incidentId, policyId, date, currency: currency.toUpperCase(), claimed, reimbursed, notes,
      expenseIds: links('expense'), evidenceIds: links('evidence'), ...(claim ? {} : { requirements: [] }),
    });
    return 'Claim saved.';
  }, {
    onOpen(form) {
      const selected = new Map();
      let previous;
      const links = form.querySelector('#claim-links');
      const refresh = () => {
        if (previous) selected.set(previous, [...links.querySelectorAll('input:checked')].map((entry) => entry.value));
        const id = form.elements.incidentId.value;
        const incident = trip.tools.incidents.find((entry) => entry.id === id);
        const checked = selected.get(id) || (claim && id === claim.incidentId ? [...claim.expenseIds, ...claim.evidenceIds] : []);
        const group = (label, type, records, name) => '<div class="claim-link-group"><h3>' + label + '</h3>'
          + (records.length ? records.map((record) => '<label><input type="checkbox" name="' + type + '.' + escape(record.id)
              + '" value="' + escape(record.id) + '"' + (checked.includes(record.id) ? ' checked' : '') + '><span>'
              + escape(name(record)) + '</span></label>').join('') : toolsBlank('None recorded for this incident.')) + '</div>';
        links.innerHTML = group('Expenses', 'expense', incident.expenses, (entry) => entry.label + ' · ' + toolMoney(entry.amount, entry.currency))
          + group('Evidence', 'evidence', incident.evidence, (entry) => entry.name);
        previous = id;
      };
      refresh();
      form.elements.incidentId.addEventListener('change', refresh);
    },
    afterSave() {
      if (!claim) location.hash = '#claims/' + trip.id + '/' + savedId;
    },
  });
}

async function exportClaim(trip, claim) {
  const incident = trip.tools.incidents.find((entry) => entry.id === claim.incidentId);
  const policy = trip.policies.find((entry) => entry.id === claim.policyId);
  const expenses = incident.expenses.filter((entry) => claim.expenseIds.includes(entry.id));
  const attachments = [];
  const files = [];
  for (const item of incident.evidence.filter((entry) => claim.evidenceIds.includes(entry.id))) {
    const name = 'evidence/' + String(files.length + 1).padStart(3, '0') + '-' + evidenceFilename(item.name, item.type);
    files.push({ name, data: await checkedEvidenceBytes(item) });
    attachments.push({ file: name, originalName: item.name, mimeType: item.type, size: item.size, sha256: item.hash, addedAt: item.addedAt });
  }
  const summary = [
    'Tripdox claim package', '', claim.title,
    'Trip: ' + trip.name + ' · ' + trip.destination + ' · ' + dates(trip),
    'Policy: ' + policy.policyName + ' · ' + policy.providerName + (policy.policyNumber ? ' · ' + policy.policyNumber : ''),
    'Incident: ' + incident.title + ' · ' + displayMoment(incident.when) + ' (local time)',
    'Status: ' + labelOf(claimStatuses, claim.status),
    claim.date ? 'Submitted: ' + displayDay(claim.date) : '',
    claim.claimed ? 'Claimed: ' + toolMoney(claim.claimed, claim.currency) : '',
    claim.reimbursed ? 'Recorded reimbursement: ' + toolMoney(claim.reimbursed, claim.currency) : '',
    claim.notes && 'Claim notes: ' + claim.notes, incident.notes && 'Incident notes: ' + incident.notes, '',
    'Selected expenses: ' + (expenses.length ? toolTotals(expenses) : 'None'),
    ...expenses.map((item) => item.date + ' · ' + item.label + ' · ' + toolMoney(item.amount, item.currency)),
    '', 'Document checklist',
    ...claim.requirements.map((item) => (item.done ? '[x] ' : '[ ] ') + item.text + (item.source ? ' (' + item.source + ')' : '')),
  ].join('\n');
  const metadata = { formatVersion: 1, exportedAt: stamp(),
    trip: { id: trip.id, name: trip.name, destination: trip.destination, startDate: trip.startDate, endDate: trip.endDate },
    policy: { id: policy.id, name: policy.policyName, provider: policy.providerName, number: policy.policyNumber },
    incident: { id: incident.id, title: incident.title, kind: incident.kind, when: incident.when, status: incident.status, notes: incident.notes, events: incident.events },
    claim, expenses, attachments };
  const archive = makeZip([{ name: 'claim-summary.txt', data: summary }, { name: 'manifest.json', data: JSON.stringify(metadata, null, 2) }, ...files]);
  downloadLocalFile(archive, 'Tripdox-claim-' + claim.id.slice(0, 8) + '.zip');
}

function localMomentInput() {
  const now = new Date();
  return localDateKey() + 'T' + [now.getHours(), now.getMinutes()].map((value) => String(value).padStart(2, '0')).join(':');
}

function handleTravelToolAction(button, trip) {
  const { action, id, parent } = button.dataset;
  const actions = {
    'budget': ['budget', 'budget cost'],
    'scenario': ['scenarios', 'scenario'],
    'plan': ['contingency', 'backup plan'],
    'contact': ['contacts', 'assistance contact'],
    'incident': ['incidents', 'incident'],
    'event': ['events', 'timeline event'],
    'expense': ['expenses', 'expense'],
    'evidence': ['evidence', 'attachment'],
    'claim': ['claims', 'claim'],
    'requirement': ['requirements', 'document requirement'],
  };
  const [kind, operation] = action.split('-');
  const definition = actions[kind];
  if (!definition) return;
  const [collection, name] = definition;
  const record = id ? toolCollection(trip, collection, parent).find((item) => item.id === id) : undefined;
  if (id) check(record, 'This record is no longer available.');
  if (operation === 'remove') return confirmToolRemoval(trip, collection, name, id, parent);
  if (operation === 'download') return kind === 'claim' ? exportClaim(trip, record) : evidenceAction(action, trip, parent, id);
  if (operation === 'preview') return evidenceAction(action, trip, parent, id);
  if (operation === 'toggle') return saveToolRecord(trip, collection, parent, record, { done: !record.done }).then(rerenderAfterAction);
  if (operation !== 'editor') return;
  if (kind === 'claim') return claimEditor(trip, record, button.dataset.incident);
  if (kind === 'evidence') return evidenceEditor(trip, parent);

  const item = record || {};
  const editors = {
    budget: () => labelField('Cost or category', 'label', item.label) + moneyFields(item, 'Estimated cost'),
    scenario: () => selectField('Scenario', 'kind', scenarioTypes, item.kind)
      + toolField('Currency code', 'currency', item.currency || 'USD', 'required maxlength="3" pattern="[A-Za-z]{3}"')
      + moneyField('At-risk trip costs', 'atRisk', item.atRisk)
      + moneyField('Additional costs', 'additional', item.additional, false)
      + moneyField('Expected refunds', 'refunds', item.refunds, false)
      + textarea('Assumptions', 'assumptions', item.assumptions),
    plan: () => labelField('Plan title', 'label', item.label) + textarea('Steps and backup arrangements', 'steps', item.steps),
    contact: () => labelField('Contact name or purpose', 'label', item.label)
      + selectField('Method', 'method', contactMethods, item.method)
      + toolField('Phone, email, or reference', 'value', item.value, 'required maxlength="180"')
      + textarea('Notes', 'notes', item.notes),
    incident: () => labelField('Incident title', 'title', item.title)
      + selectField('Type', 'kind', incidentTypes, item.kind || button.dataset.kind)
      + toolField('Local date and time', 'when', item.when || localMomentInput(), 'required', 'datetime-local')
      + selectField('Status', 'status', incidentStatuses, item.status)
      + textarea('What happened?', 'notes', item.notes),
    event: () => toolField('Local date and time', 'when', item.when || localMomentInput(), 'required', 'datetime-local')
      + textarea('What happened?', 'text', item.text),
    expense: () => labelField('Expense or category', 'label', item.label)
      + toolField('Date', 'date', item.date || localDateKey(), 'required', 'date')
      + moneyFields(item) + textarea('Notes', 'notes', item.notes),
    requirement: () => textarea('Document or action', 'text', item.text) + textarea('Source or instructions', 'source', item.source),
  };
  const transform = (data) => {
    if (kind === 'scenario') {
      const total = scenarioLoss(data);
      check(total >= 0n, 'Expected refunds cannot exceed the combined costs.');
      const gross = decimalFromCents(total);
      check(enteredAmount(gross), 'The calculated loss is too large to save.');
      return { ...data, amount: gross };
    }
    if (!record && kind === 'incident') return { ...data, events: [], expenses: [], evidence: [] };
    if (!record && kind === 'requirement') return { ...data, done: false };
    return data;
  };
  return editToolRecord(trip, collection, name, record, parent, editors[kind](), transform,
    !record && kind === 'incident' ? (savedId) => { location.hash = '#incidents/' + trip.id + '/' + savedId; } : undefined);
}
