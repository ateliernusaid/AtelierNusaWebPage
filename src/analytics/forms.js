import { SITE_BUILD_ID } from './build.js';
import { getAttribution, getTrafficKind } from './attribution.js';
import { ANALYTICS_EVENTS, VALIDATION_FIELDS, trackEvent } from './events.js';

function readField(form, name, fallbackId) {
  return form.elements.namedItem(name)?.value?.trim() ||
    (fallbackId ? form.querySelector(`#${fallbackId}`)?.value?.trim() : '') ||
    '';
}

function setBusy(form, busy) {
  const button = form.querySelector('button[type="submit"]');
  if (!button) return;
  if (busy) {
    button.dataset.originalLabel = button.textContent;
    button.disabled = true;
    button.textContent = form.dataset.loadingLabel || 'Sending...';
  } else {
    button.disabled = false;
    button.textContent = button.dataset.originalLabel || 'Send';
  }
}

function showSuccess(form) {
  const shell = form.closest('[data-lead-shell]');
  const success = shell?.querySelector('[data-lead-success]');
  if (success) {
    const content = shell.querySelector('[data-lead-content]');
    if (content) {
      content.hidden = true;
      content.style.display = 'none';
    } else {
      form.hidden = true;
    }
    success.hidden = false;
    const isId = document.documentElement.lang.toLowerCase().startsWith('id');
    const heading = success.querySelector?.('h2, h3, .success-title');
    const message = success.querySelector?.('p');
    if (heading) heading.textContent = isId ? 'Brief Anda sudah tersimpan' : 'Your brief has been saved';
    if (message) message.textContent = isId
      ? 'Tim akan meninjau brief Anda. Anda dapat melanjutkan percakapan lewat WhatsApp; pesan di aplikasi perlu Anda kirim sendiri.'
      : 'Our team will review your brief. You can continue the conversation on WhatsApp; you still need to send the message in the app.';
    success.style.display = 'block';
  }
}

function showDryRun(form, failed = false) {
  const shell = form.closest('[data-lead-shell]');
  let notice = shell?.querySelector('[data-lead-error]');
  if (!notice) {
    notice = document.createElement('p');
    notice.dataset.leadError = 'true';
    notice.setAttribute('role', 'status');
    form.appendChild(notice);
  }
  const isId = document.documentElement.lang.toLowerCase().startsWith('id');
  notice.textContent = isId
    ? `Mode uji internal (dry-run): ${failed ? 'pemeriksaan gagal' : 'pemeriksaan berhasil'}. Tidak ada lead tersimpan, notifikasi, atau WhatsApp terkirim.`
    : `Internal test mode (dry-run): check ${failed ? 'failed' : 'passed'}. No lead saved, notifications sent, or WhatsApp opened.`;
  notice.hidden = false;
  const fallback = shell?.querySelector('[data-lead-fallback]');
  if (fallback) { fallback.hidden = true; fallback.removeAttribute?.('href'); }
  setBusy(form, false);
}

let submissionSequence = 0;
function createSubmissionId() {
  submissionSequence += 1;
  return `sub_${Date.now().toString(36)}_${submissionSequence.toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function validationMetadata(form) {
  const validation_errors = {};
  for (const name of VALIDATION_FIELDS) {
    const field = form.elements.namedItem(name);
    if (field?.validity?.valid === false) validation_errors[name] = field.validity.valueMissing ? 'required' : 'format';
  }
  const invalid_fields = Object.keys(validation_errors);
  return { invalid_fields, validation_errors, validation_reason: Object.values(validation_errors).includes('required') ? 'required' : 'format' };
}

const WHATSAPP_NUMBER = '6285190645078';

function buildWhatsAppHandoff(fields) {
  const isId = document.documentElement.lang.toLowerCase().startsWith('id');
  const lines = isId
    ? ['Halo Atelier Nusa, saya ingin konsultasi proyek.']
    : ['Hi Atelier Nusa, I would like to discuss a project.'];
  const label = isId
    ? { name: 'Nama', phone: 'WhatsApp', type: 'Jenis proyek', location: 'Lokasi', stage: 'Tahap proyek', budget: 'Anggaran', message: 'Detail' }
    : { name: 'Name', phone: 'WhatsApp', type: 'Project type', location: 'Location', stage: 'Project stage', budget: 'Budget', message: 'Details' };
  for (const key of ['name', 'phone', 'type', 'location', 'stage', 'budget', 'message']) {
    if (fields[key]) lines.push(`${label[key]}: ${fields[key]}`);
  }
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
}

// The API POST is the only delivery path, so a failure used to lose the lead outright.
// Offer the WhatsApp handoff instead of a dead-end error.
function showDeliveryError(form, fields) {
  const shell = form.closest('[data-lead-shell]');
  let error = shell?.querySelector('[data-lead-error]');
  if (!error) {
    error = document.createElement('p');
    error.dataset.leadError = 'true';
    error.setAttribute('role', 'alert');
    error.style.cssText = 'margin-top:12px;color:#f0a6a6;font-size:14px;line-height:1.5;';
    form.appendChild(error);
  }
  const isId = document.documentElement.lang.toLowerCase().startsWith('id');
  error.textContent = form.dataset.errorLabel || (isId
    ? 'Form gagal terkirim. Lanjutkan lewat WhatsApp agar brief Anda tidak hilang.'
    : 'The form could not be submitted. Continue on WhatsApp so your brief is not lost.');
  error.hidden = false;

  let fallback = shell?.querySelector('[data-lead-fallback]');
  if (!fallback) {
    fallback = document.createElement('a');
    fallback.dataset.leadFallback = 'true';
    fallback.dataset.waLabel = 'lead-form-fallback';
    fallback.target = '_blank';
    fallback.rel = 'noopener';
    fallback.className = 'btn btn--primary';
    fallback.style.cssText = 'margin-top:12px;width:100%;justify-content:center;';
    error.insertAdjacentElement('afterend', fallback);
  }
  fallback.href = buildWhatsAppHandoff(fields);
  fallback.textContent = isId ? 'Lanjut via WhatsApp' : 'Continue on WhatsApp';
  fallback.hidden = false;
}

function readLeadFields(form) {
  return {
    name: readField(form, 'nama', 'hp-name'),
    phone: readField(form, 'telepon', 'hp-phone'),
    email: readField(form, 'email'),
    type: readField(form, 'jenis_proyek', 'hp-type'),
    location: readField(form, 'lokasi', 'hp-location'),
    stage: readField(form, 'tahap', 'hp-stage'),
    message: readField(form, 'pesan', 'hp-message'),
    budget: readField(form, 'anggaran', 'hp-budget'),
  };
}
function getFormCtaId(form) {
  if (form.dataset.ctaId) return form.dataset.ctaId;
  const explicit = form.querySelector('[type="submit"][data-cta-id]')?.dataset.ctaId;
  if (explicit) return explicit;
  const formName = form.dataset.formName || window.location.pathname.replace(/^\/+|\/+$/g, '') || 'home';
  return `${formName.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '')}_form_submit`;
}

function getFunnelContext(form) {
  const formName = form.dataset.formName || window.location.pathname || '/';
  return {
    source: 'website',
    form_id: form.id || formName,
    form_name: formName,
    page_path: window.location.pathname || '/',
    ...(getFormCtaId(form) ? { cta_id: getFormCtaId(form) } : {}),
  };
}
async function submitToAgent(form, fields, waWindow, formContext, isProbe) {
  const { name, phone, email, type, location, stage, message, budget } = fields;
  const attribution = getAttribution();
  const payload = {
    source: 'website',
    build_id: SITE_BUILD_ID,
    submission_id: formContext.submission_id,
    ...(formContext.traffic_kind ? { traffic_kind: formContext.traffic_kind } : {}),
    ...(isProbe ? { __probe: true } : {}),
    name,
    phone,
    email,
    projectType: type,
    location,
    stage,
    message,
    budget,
    page: window.location.pathname,
    landing_page: attribution.landing_page,
    referrer: document.referrer,
    lead_source: attribution.lead_source,
    cta_id: formContext.cta_id || '',
    form_id: formContext.form_id,
    form_name: formContext.form_name,
    session_id: attribution.session_id || '',
    utm_source: attribution.utm_source,
    utm_medium: attribution.utm_medium,
    utm_campaign: attribution.utm_campaign,
    utm_term: attribution.utm_term,
    utm_content: attribution.utm_content,
    gclid: attribution.gclid,
    fbclid: attribution.fbclid,
    website: form.querySelector('input[name="website"]')?.value?.trim() || '',
  };

  const response = await fetch('/api/lead', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  let result = {};
  try {
    result = await response.json();
  } catch {
    // A successful lead response is expected to be JSON; malformed responses are treated as failures.
  }
  if (!response.ok || result?.success !== true || (!isProbe && (result.accepted === false || result.dry_run === true || typeof result.leadId !== 'string' || !result.leadId)) || (isProbe && result.dry_run !== true)) {
    throw new Error(`Lead submission failed (${response.status})`);
  }
  if (isProbe) {
    trackEvent(ANALYTICS_EVENTS.leadDeliverySuccess, formContext);
    showDryRun(form);
    return;
  }
  trackEvent(ANALYTICS_EVENTS.leadSubmit, formContext);
  trackEvent(ANALYTICS_EVENTS.leadDeliverySuccess, formContext);

  trackEvent(ANALYTICS_EVENTS.consultationRequested, formContext);

  // Count the Ads conversion only after the browser accepts the lead handoff.
  trackEvent('ads_conversion_Contact_1', {
    ...formContext,
    value: 1.0,
    currency: 'IDR',
  });
  // Google Ads conversion — WhatsApp/Contact lead (AW-17872287905)
  try {
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'conversion', {
        send_to: 'AW-17872287905/HE4GCImO_uYcEKHxlcpC'
      });
    }
  } catch {
    // The lead is already accepted; Ads failure must not show a delivery error.
  }

  if (waWindow) {
    waWindow.location.href = buildWhatsAppHandoff(fields);
  } else {
    window.location.href = buildWhatsAppHandoff(fields);
  }
  showSuccess(form);
}

function adaptLegacyForm(form) {
  const shell = form.closest('[data-lead-shell], .lead-form, .form-box, .form-card') || form.parentElement;
  const content = form.closest('[data-lead-content], #form-content, #input-view') || form.parentElement;
  const success = shell?.querySelector('#success-msg');
  if (!shell || !success) return false;

  shell.dataset.leadShell = 'true';
  content.dataset.leadContent = 'true';
  success.dataset.leadSuccess = 'true';
  form.dataset.leadForm = 'true';
  form.dataset.formName = form.dataset.formName || window.location.pathname.replace(/^\/+|\/+$/g, '') || 'legacy-landing';
  form.dataset.loadingLabel = form.dataset.loadingLabel || (document.documentElement.lang.toLowerCase().startsWith('id') ? 'Mengirim...' : 'Sending...');

  const fields = {
    nama: 'f-name',
    telepon: 'f-phone',
    jenis_proyek: 'f-type',
    lokasi: 'f-location',
    tahap: 'f-stage',
    anggaran: 'f-budget',
    pesan: 'f-message',
  };
  for (const [name, id] of Object.entries(fields)) {
    const field = form.querySelector(`#${id}`);
    if (field && !field.name) field.name = name;
  }
  const landStatus = form.querySelector('#f-lahan');
  if (landStatus && !form.elements.namedItem('tahap')) landStatus.name = 'tahap';
  return true;
}

export function initLegacyLeadForms(root = document) {
  root.querySelectorAll('form#lead-form-el:not([data-lead-form])').forEach(adaptLegacyForm);
  initLeadForms(root);
}

export function initLeadForms(root = document) {
  root.querySelectorAll('[data-lead-form]').forEach((form) => {
    if (form.dataset.leadReady === 'true') return;
    form.dataset.leadReady = 'true';
    // Native validation otherwise suppresses submit entirely. Keep its visible UI,
    // but run it ourselves so invalid attempts can be measured without values.
    form.noValidate = true;
    let submitting = false;

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (submitting) return;
      const trafficKind = getTrafficKind();
      const formContext = {
        ...getFunnelContext(form),
        submission_id: createSubmissionId(),
        ...(trafficKind === 'internal' ? { traffic_kind: trafficKind } : {}),
      };
      const validation = validationMetadata(form);
      if (validation.invalid_fields.length) trackEvent(ANALYTICS_EVENTS.leadValidationFailed, { ...formContext, ...validation });
      if (!form.reportValidity()) return;
      // Honeypot filled: pretend success and drop the submission silently.
      if (form.querySelector('input[name="website"]')?.value?.trim()) {
        showSuccess(form);
        return;
      }

      const fields = readLeadFields(form);
      const isProbe = ['internal', 'test'].includes(formContext.traffic_kind);
      trackEvent(ANALYTICS_EVENTS.leadSubmitAttempt, formContext);
      const waWindow = isProbe ? null : window.open('', '_blank', 'noopener,noreferrer');
      submitting = true;
      setBusy(form, true);
      submitToAgent(form, fields, waWindow, formContext, isProbe).catch((error) => {
        console.error('[Atelier Nusa] Lead submission failed:', error);
        if (waWindow && !waWindow.closed) waWindow.close();
        setBusy(form, false);
        if (isProbe) showDryRun(form, true);
        else showDeliveryError(form, fields);
        trackEvent(ANALYTICS_EVENTS.leadDeliveryFailed, formContext);
      }).finally(() => { submitting = false; });
    }, true);

    let formStarted = false;
    // Historical lead_form_start means first focus, not first typed input.
    form.addEventListener('focusin', (event) => {
      const field = event.target;
      if (formStarted || !field?.matches?.('input, select, textarea') || field.name === 'website' || ['submit', 'button', 'hidden'].includes(field.type)) return;
      formStarted = true;
      trackEvent(ANALYTICS_EVENTS.leadFormStart, getFunnelContext(form));
    });
  });
}
