"use strict";
// Bound once by session-context.js; unmanaged development keeps legacy storage.
const localStorage = globalThis.NightMeritStorage || globalThis.localStorage;
if (!globalThis.NightMeritTime) {
  const notice = document.createElement('p');
  notice.setAttribute('role', 'alert');
  notice.textContent = 'Les règles d’heure sont indisponibles. Rechargez avant de préparer une mission.';
  document.body.prepend(notice);
  document.querySelectorAll('button,input,select,textarea').forEach(el => {el.disabled = true;});
  throw new Error('time_authority_unavailable');
}

// UI preference only: never read by scientific or persistence handlers.
const UI_MODE_KEY = "nightmerit.ui-mode.v1";
const UI_MODE_LABELS = {
  "nav-tonight": ["Préparer ma séance", "Ce soir"],
  "outcome-reopen": ["Mes observations", "Retrouver les observations enregistrées récentes"],
  "history-open": ["Mon historique", "Historique des validations"],
  "history-title": ["Mon historique", "Historique des validations"],
  "add-field-observation-message": ["Noter les conditions sur place", "Ajouter une observation terrain"],
  "add-field-observation-decision": ["Noter les conditions sur place", "Ajouter une observation terrain"],
  "add-field-observation-mission": ["Noter les conditions sur place", "Ajouter une observation terrain"],
};
function normalizeUiMode(value) { return value === "pro" ? "pro" : "simple"; }
let appliedUiMode = null;
let uiPresentationListener = null;
function applyUiMode(value) {
  const mode = normalizeUiMode(value);
  if (appliedUiMode === mode) {
    updateHistoryFilterSummary();
    return;
  }
  const initialized = appliedUiMode !== null;
  appliedUiMode = mode;
  document.documentElement.dataset.uiMode = mode;
  if (initialized) updateHistoryFilterSummary();
  document.querySelector("#ui-mode").value = mode;
  for (const [id, labels] of Object.entries(UI_MODE_LABELS)) {
    const element = document.getElementById(id);
    if (element) element.textContent = labels[mode === "pro" ? 1 : 0];
  }
  document.querySelectorAll("[data-simple-text]").forEach(element => {
    element.textContent = mode === "pro" ? element.dataset.proText : element.dataset.simpleText;
  });
  if (uiPresentationListener) uiPresentationListener(mode);
  // Disclosure changes do not reset inputs, selections, filters, or requests.
  document.querySelectorAll("[data-mode-disclosure]").forEach(element => { element.open = mode === "pro"; });
}
function initializeUiMode() {
  let saved = null;
  try { saved = localStorage.getItem(UI_MODE_KEY); } catch (_) {}
  applyUiMode(saved);
  document.querySelector("#ui-mode").addEventListener("change", event => {
    const mode = normalizeUiMode(event.target.value);
    applyUiMode(mode);
    try { localStorage.setItem(UI_MODE_KEY, mode); } catch (_) {}
  });
  window.addEventListener("storage", event => {
    if (!globalThis.NightMeritStorageEvent && event.storageArea && event.storageArea !== localStorage) return;
    event = globalThis.NightMeritStorageEvent ? globalThis.NightMeritStorageEvent(event) : event;
    if (!event) return;
    if (event.key === UI_MODE_KEY || event.key === null) applyUiMode(event.newValue);
  });
}
initializeUiMode();


const ui = Object.freeze({
  configurationLoading: document.querySelector("#configuration-loading"),
  configurationError: document.querySelector("#configuration-error"),
  configurationErrorMessage: document.querySelector("#configuration-error-message"),
  configurationRetry: document.querySelector("#configuration-retry"),
  configurationRecover: document.querySelector("#configuration-recover"),
  configurationRecoveryConfirmation: document.querySelector("#configuration-recovery-confirmation"),
  configurationRecoveryCancel: document.querySelector("#configuration-recovery-cancel"),
  configurationRecoveryConfirm: document.querySelector("#configuration-recovery-confirm"),
  onboarding: document.querySelector("#onboarding"),
  formError: document.querySelector("#configuration-form-error"),
  availability: document.querySelector("#availability-step"),
  availabilityForm: document.querySelector("#availability-form"),
  savedMissionEntry: document.querySelector("#saved-mission-entry"),
  savedMissionTarget: document.querySelector("#saved-mission-target"),
  savedMissionChoice: document.querySelector("#saved-mission-choice"),
  openSavedMission: document.querySelector("#open-saved-mission"),
  availabilityError: document.querySelector("#availability-error"),
  availabilityOvernightHint: document.querySelector("#availability-overnight-hint"),
  availabilitySiteTimezone: document.querySelector("#availability-site-timezone"),
  availabilityTimezoneWarning: document.querySelector("#availability-timezone-warning"),
  recommendationSubmit: document.querySelector("#request-recommendation"),
  loading: document.querySelector("#loading-state"),
  message: document.querySelector("#message-state"),
  pendingAcceptance: document.querySelector("#pending-acceptance-state"),
  pendingAcceptanceMessage: document.querySelector("#pending-acceptance-message"),
  retryPendingAcceptance: document.querySelector("#retry-pending-acceptance"),
  decision: document.querySelector("#decision"),
  refresh: document.querySelector("#refresh"),
  editConfiguration: document.querySelector("#edit-configuration"),
  editAvailability: document.querySelector("#edit-availability"),
  retry: document.querySelector("#message-retry"),
  mission: document.querySelector("#mission-dialog"),
  openMission: document.querySelector("#open-mission"),
  closeMission: document.querySelector("#close-mission"),
  missionBack: document.querySelector("#mission-back"),
  observation: document.querySelector("#field-observation-dialog"),
  closeObservation: document.querySelector("#close-field-observation"),
  addObservationMessage: document.querySelector("#add-field-observation-message"),
  addObservationDecision: document.querySelector("#add-field-observation-decision"),
  addObservationMission: document.querySelector("#add-field-observation-mission"),
  acceptanceStatus: document.querySelector("#acceptance-status"),
  recommendationConfidencePanel: document.querySelector("#recommendation-confidence"),
  recommendationConfidence: document.querySelector("#recommendation-confidence-value"),
  alternatives: document.querySelector("#alternatives-section"),
  alternativesList: document.querySelector("#alternatives-list"),
  primaryIntentChoice: document.querySelector("#primary-intent-choice"),
});

const state = {
  view: "loading_configuration",
  viewRevision: 0,
  configuration: null,
  configurationDraft: {
    site: null,
    equipment: null,
    projects: {},
  },
  availability: null,
  currentDecision: null,
  selectedProjectId: null,
  currentDecisionSiteFingerprint: null,
  configurationGeneration: 0,
  configurationInFlightGeneration: null,
  configurationNavigationOwner: null,
  decisionSiteGeneration: 0,
  decisionSiteReloadRequired: false,
  acceptedMission: null,
  savedMissions: [],
  savedMissionProjectId: null,
  savedMissionHistoryUnavailable: false,
  savedMissionLoading: false,
  missionWeatherChecks: {},
  missionWeatherOrigins: {},
  pendingAcceptanceAttempt: null,
  pendingAcceptanceStorageInvalid: false,
  acceptingRecommendation: false,
  acceptanceRequestOwner: null,
  acceptanceRecoveryNavigationOwner: null,
  acceptanceBlocked: false,
  savingConfiguration: false,
  requestingRecommendation: false,
  configurationErrorCode: null,
  recoveringConfiguration: false,
  progressEditor: null,
  progressEditorBaseline: null,
  sessions: [],
  activeSessionId: null,
  fieldObservationSelectedExecutionId: null,
  sessionEvidenceInputExecutionId: null,
  sessionBusy: false,
  sessionWriteAttempted: false,
  sessionWriteUncertain: false,
  observationBusy: false,
  // Opening anchor detects external changes; draft context is the effective payload lineage.
  fieldObservationAnchorContext: null,
  fieldObservationDraftContext: null,
  fieldObservationInitialObservedAt: null,
  fieldObservationDecisionConfirmedAt: null,
  fieldObservationDecisionConfirmationRequired: false,
  recentDecisions: null,
  fieldObservationContextInvalid: false,
  invalidFieldObservationContextKey: null,
  fieldObservationConflict: null,
  fieldObservationLock: null,
  fieldObservationInventoryReady: false,
};

const historyState = {generation: 0, cursor: null, open: false};

const SESSION_PENDING_KEY = "astropilot.pendingSession";

async function sessionFetch(url, options) {
  if (globalThis.ASTROPILOT_SESSION_TIMING !== true) return fetch(url, options);
  const started = performance.now();
  try {
    const response = await fetch(url, options);
    console.info("session-request", options?.method || "GET", url,
      performance.now() - started, response.status, response.headers?.get("Server-Timing"));
    return response;
  } catch (error) {
    console.info("session-request", options?.method || "GET", url,
      performance.now() - started, "network-error");
    throw error;
  }
}

const guardianUI = {status: null, displayStatus: null, generation: 0, pending: false, uncertain: false, message: "", readAt: 0};
const GUARDIAN_UNCERTAIN = "Résultat incertain — vérifiez l’état avant de confirmer à nouveau.";

function guardianEligible() {
  const value = guardianUI.status;
  const elapsed = Math.max(0, performance.now() - guardianUI.readAt);
  return Boolean(value?.guardian_mode_enabled && value.execution_id === state.activeSessionId
    && currentSession()?.execution.status === "in_progress" && value.owned_here
    && value.renewal_eligible && value.owner_instance_id
    && Date.parse(value.expires_at) >= Date.parse(value.server_time) + elapsed);
}

function renderGuardianRenewal() {
  const value = guardianUI.status || guardianUI.displayStatus;
  const closed = ["completed", "interrupted"].includes(currentSession()?.execution.status);
  const exact = value?.execution_id === state.activeSessionId;
  document.querySelector("#guardian-renewal").hidden = !exact || !value?.guardian_mode_enabled;
  const eligible = guardianEligible();
  const button = document.querySelector("#guardian-confirm");
  button.hidden = !exact || !value?.guardian_mode_enabled || currentSession()?.execution.status !== "in_progress";
  button.disabled = !eligible || guardianUI.pending || guardianUI.uncertain || state.sessionBusy;
  const session = currentSession();
  const zone = missionTimezone(session?.mission, state.acceptedMission);
  text("#guardian-last-confirmation", !closed && value?.confirmed_at
    ? missionDateTimeLabel(value.confirmed_at, zone) : "Aucune confirmation acceptée");
  text("#guardian-deadline", !closed && value?.expires_at ? `${missionDateTimeLabel(value.expires_at, zone)} (15 minutes)` : "Aucune échéance");
  text("#guardian-ownership", closed ? "Session clôturée. Confirmation Guardian indisponible."
    : session?.execution.status === "not_started"
    ? "Démarrez cette session pour activer la confirmation Guardian et son échéance de 15 minutes."
    : eligible ? "Propriété confirmée à la dernière lecture · confirmation fraîche selon l’heure serveur"
    : !guardianUI.status ? "Propriété et fraîcheur non vérifiées. Vérifiez l’état Guardian avant de poursuivre."
    : "Renouvellement indisponible. Après expiration, redémarrage ou perte de propriété, une nouvelle session explicite est requise. Vous pouvez clôturer l’ancienne session.");
  text("#guardian-message", guardianUI.message);
}

async function readGuardianRenewal(executionId = state.activeSessionId) {
  const generation = ++guardianUI.generation;
  guardianUI.status = null;
  renderGuardianRenewal();
  if (!executionId) return null;
  const response = await sessionFetch(`/v1/executions/${encodeURIComponent(executionId)}/guardian-renewal`, {cache: "no-store"});
  if (!response.ok) throw new Error("guardian_status_unavailable");
  const value = await response.json();
  if (value.schema_version !== "guardian-explicit-renewal-v1" || value.execution_id !== executionId
      || typeof value.guardian_mode_enabled !== "boolean" || !Number.isFinite(Date.parse(value.server_time))
      || (value.guardian_mode_enabled && (typeof value.owner_instance_id !== "string" || !value.owner_instance_id))) {
    throw new Error("guardian_status_invalid");
  }
  if (generation === guardianUI.generation && executionId === state.activeSessionId) {
    guardianUI.status = value;
    guardianUI.displayStatus = value;
    guardianUI.readAt = performance.now();
    renderGuardianRenewal();
  }
  return value;
}

async function refreshGuardianRenewal() {
  try {
    await readGuardianRenewal();
    guardianUI.uncertain = false;
    guardianUI.message = "État relu. Cette lecture ne prouve pas qu’une requête incertaine a été acceptée.";
  } catch (_) {
    guardianUI.message = "Statut Guardian indisponible. Vérifiez l’état avant de poursuivre.";
  }
  renderGuardianRenewal();
}

async function confirmGuardianRenewal() {
  if (!guardianEligible() || guardianUI.pending || guardianUI.uncertain || state.sessionBusy) return;
  const executionId = state.activeSessionId;
  const owner = guardianUI.status.owner_instance_id;
  const key = crypto.randomUUID();
  guardianUI.pending = true;
  guardianUI.message = "Confirmation en cours…";
  renderGuardianRenewal();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await sessionFetch(`/v1/executions/${encodeURIComponent(executionId)}/guardian-renewal`, {
      method: "POST", signal: controller.signal,
      headers: {"Content-Type": "application/json", "Idempotency-Key": key},
      body: JSON.stringify({schema_version: "guardian-explicit-renewal-v1",
        confirmation: "USER_CONFIRMS_ACQUISITION_CONTINUES", owner_instance_id: owner}),
    });
    const result = await response.json();
    if (!response.ok) {
      if (response.status >= 500 || result.ownership === "unknown") throw new Error("ambiguous");
      guardianUI.message = "Confirmation refusée. Vérifiez le statut ; une nouvelle session explicite peut être requise.";
    } else {
      if (result.execution_id !== executionId || result.owner_instance_id !== owner
          || result.confirmation_kind !== "USER_ASSERTION" || !Number.isFinite(Date.parse(result.confirmed_at))
          || !Number.isFinite(Date.parse(result.expires_at)) || typeof result.replayed !== "boolean") throw new Error("ambiguous");
      // No optimistic extension: only accepted server timestamps are presented.
      if (executionId === state.activeSessionId && guardianUI.status) {
        guardianUI.status = {...guardianUI.status, confirmed_at: result.confirmed_at, expires_at: result.expires_at};
      }
      guardianUI.message = result.replayed ? "Confirmation antérieure relue ; échéance originale conservée." : "Confirmation utilisateur acceptée.";
    }
    await readGuardianRenewal(executionId);
  } catch (_) {
    guardianUI.uncertain = true;
    guardianUI.status = null;
    guardianUI.message = GUARDIAN_UNCERTAIN;
  } finally {
    clearTimeout(timeout);
    guardianUI.pending = false;
    renderGuardianRenewal();
  }
}

async function guardianTransitionHeaders(executionId) {
  const value = await readGuardianRenewal(executionId);
  return value.guardian_mode_enabled ? {"Idempotency-Key": crypto.randomUUID(),
    "X-Guardian-Owner-Instance-Id": value.owner_instance_id} : {};
}

function sessionMessage(message, {error = false, success = false} = {}) {
  text("#session-status", message);
  const element = document.querySelector("#session-status");
  element.classList?.toggle("error", error);
  element.classList?.toggle("confirmation-success", success && !error);
}

function sessionHours(seconds) {
  if (seconds == null) return "inconnu";
  const minutes = Math.round(Number(seconds) / 60);
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

function currentSession() {
  return state.sessions.find((item) => item.execution.execution_id === state.activeSessionId) || null;
}

function usableEvidence(session) {
  return (session?.evidence || []).find((item) => item.category === "acquisition"
    && Number(item.usable_integration_duration) > 0);
}

// An explicit zero is a supplied observation; null or a missing record is unknown.
// A subsequent positive observation (revised sorting) takes precedence.
function noRetainedImages(session) {
  return session?.execution.status === "completed" && !session.credit && !usableEvidence(session)
    && (session.evidence || []).some(item => item.category === "acquisition"
      && item.source === "user" && item.usable_integration_duration === 0);
}

function sessionStatus(status) {
  return ({unconfirmed: "Session non confirmée", completed: "Terminée", interrupted: "Interrompue",
    in_progress: "En cours", not_started: "À démarrer"})[status] || status;
}

function sessionEvidenceDuration() {
  const method = document.querySelector("#session-duration-method").value;
  if (method === "frames") {
    const frames = Number(document.querySelector("#session-retained-frames").value);
    const seconds = Number(document.querySelector("#session-frame-seconds").value);
    const total = frames * seconds;
    return Number.isSafeInteger(frames) && frames > 0 && Number.isFinite(seconds) && seconds >= 0.000001
      && Number.isFinite(total) && total <= Number.MAX_SAFE_INTEGER ? total : null;
  }
  const hours = Number(document.querySelector("#session-hours").value);
  const minutes = Number(document.querySelector("#session-minutes").value);
  const seconds = Number(document.querySelector("#session-seconds").value);
  const total = (hours * 60 + minutes) * 60 + seconds;
  return Number.isInteger(hours) && hours >= 0 && Number.isInteger(minutes) && minutes >= 0
    && minutes <= 59 && Number.isFinite(seconds) && seconds >= 0 && seconds < 60
    && Number.isFinite(total) && total >= 0.000001 && total <= Number.MAX_SAFE_INTEGER ? total : null;
}

function usablePoseDuration(seconds) {
  if (seconds == null) return "inconnu";
  seconds = Math.round(seconds * 1000000) / 1000000;
  const whole = Math.floor(seconds);
  const remainder = Math.round((seconds - whole) * 1000000) / 1000000;
  const trailing = (whole % 60) + remainder;
  return `${Math.floor(whole / 3600)} h ${String(Math.floor(whole / 60) % 60).padStart(2, "0")}`
    + (trailing ? ` ${String(trailing).replace(".", ",")} s` : "");
}

function updateSessionDurationPreview() {
  const frames = document.querySelector("#session-duration-method").value === "frames";
  document.querySelector("#session-frames-inputs").hidden = !frames;
  document.querySelector("#session-duration-inputs").hidden = frames;
  const seconds = sessionEvidenceDuration();
  if (seconds != null) sessionMessage("Vérifiez le total ci-dessous, puis enregistrez la durée.");
  text("#session-duration-preview", seconds == null
    ? (frames ? "Renseignez les clichés conservés et leur durée pour calculer le total." : "Indiquez le temps de pose total des images conservées.")
    : `Temps de pose à enregistrer pour cette session : ${usablePoseDuration(seconds)}.`);
}

function restoreSessionEvidenceInputs(session) {
  const executionId = session?.execution.execution_id || null;
  if (executionId === state.sessionEvidenceInputExecutionId) return;
  state.sessionEvidenceInputExecutionId = executionId;
  const evidence = usableEvidence(session);
  const pending = executionId ? JSON.parse(localStorage.getItem(`astropilot.pendingEvidence.${executionId}`) || "null") : null;
  const savedSeconds = Number.isFinite(pending?.seconds) ? pending.seconds
    : Number.isFinite(pending?.minutes) ? pending.minutes * 60 : 0;
  const total = evidence ? Number(evidence.usable_integration_duration) : Math.max(0, savedSeconds);
  document.querySelector("#session-duration-method").value = evidence || total > 0 ? "duration" : "frames";
  document.querySelector("#session-retained-frames").value = pending?.frames ?? "";
  document.querySelector("#session-frame-seconds").value = pending?.frame_seconds ?? "";
  if (!evidence && pending?.method === "frames") document.querySelector("#session-duration-method").value = "frames";
  document.querySelector("#session-hours").value = String(Math.floor(total / 3600));
  document.querySelector("#session-minutes").value = String(Math.floor(total / 60) % 60);
  document.querySelector("#session-seconds").value = String(Math.round((total % 60) * 1000000) / 1000000);
  updateSessionDurationPreview();
}

function updateMissionConditionsControl() {
  document.querySelector("#mission-check-conditions").disabled = !state.missionConditionsReady
    || state.requestingRecommendation || state.sessionBusy || state.sessionWriteUncertain
    || state.sessions.some(item => ["in_progress", "unconfirmed"].includes(item.execution?.status));
}

function renderSession() {
  updateMissionConditionsControl();
  const session = currentSession();
  restoreSessionEvidenceInputs(session);
  const status = session?.execution.status;
  if (["completed", "interrupted"].includes(status)) {
    // A canonical session read makes an earlier renewal confirmation obsolete.
    guardianUI.message = "";
    guardianUI.uncertain = false;
  }
  const knownStatus = ["not_started", "in_progress", "completed", "interrupted", "unconfirmed"].includes(status);
  const choice = document.querySelector("#session-choice");
  choice.replaceChildren();
  const noSessionOption = document.createElement("option");
  noSessionOption.value = "";
  noSessionOption.textContent = "Sans séance photo";
  choice.append(noSessionOption);
  for (const item of state.sessions) {
    const option = document.createElement("option");
    option.value = item.execution.execution_id;
    const context = state.acceptedMission?.mission_id === item.mission_id ? state.acceptedMission : item;
    const startLabel = item.execution.actual_start
      ? missionDateTimeLabel(item.execution.actual_start, missionTimezone(item.mission, context))
      : "À démarrer";
    option.textContent = `${startLabel} · ${noRetainedImages(item) ? "Aucune image retenue" : sessionStatus(item.execution.status)}`;
    choice.append(option);
  }
  choice.hidden = !state.sessions.length;
  choice.value = session?.execution.execution_id || "";
  const intentId = session?.acquisition_intent_id || state.acceptedMission?.acquisitionIntentId;
  text("#session-intent", `Intent de la mission : ${intentId || "non défini"}`);
  const blockingSession = state.sessions.find(item => ["in_progress", "unconfirmed"].includes(item.execution?.status));
  document.querySelector("#session-start").hidden = state.missionConditionsReady === false
    || Boolean(blockingSession)
    || Boolean(session) && (!knownStatus || status === "in_progress" || status === "unconfirmed");
  document.querySelector("#session-start").textContent = status === "not_started"
    ? "Démarrer cette séance photo" : "Démarrer une nouvelle séance photo";
  // Presentation only: saving usable duration and then adding progress take precedence.
  document.querySelector("#session-start").className = status === "completed" && !session.credit
    ? "secondary-button" : "primary-button";
  document.querySelector("#session-close-actions").hidden = status !== "in_progress";
  document.querySelector("#session-no-images").hidden = status !== "completed"
    || Boolean(usableEvidence(session)) || Boolean(session?.credit) || noRetainedImages(session);
  document.querySelector("#session-evidence").hidden = status !== "completed"
    || Boolean(usableEvidence(session)) || noRetainedImages(session);
  const evidence = usableEvidence(session);
  const nextStep = !session
    ? "Démarrez une session uniquement lorsque vous commencez réellement vos prises de vue."
    : !knownStatus || status === "unconfirmed"
      ? "L’état de cette session doit être vérifié avant de poursuivre. Aucune durée ne sera ajoutée ici."
      : status === "interrupted"
        ? "Cette session interrompue n’ajoute aucun temps au projet."
        : status === "not_started"
          ? "Démarrez cette session lorsque vous commencez réellement vos prises de vue."
          : status === "in_progress"
            ? "Après vos prises de vue, terminez la session. Vous pourrez ensuite renseigner le temps de pose des images utilisables."
            : session.credit
              ? "Cette durée a déjà été ajoutée au projet. Ne la recopiez pas dans votre temps de départ. Le total acquis et le temps restant sont affichés ci-dessous."
              : noRetainedImages(session)
                ? "Aucune image retenue : ce résultat est enregistré. Aucun temps n’a été ajouté au projet."
              : evidence
                ? "La durée utilisable est enregistrée, mais pas encore ajoutée au projet. Vérifiez les valeurs, puis cliquez sur « Ajouter cette durée à mon avancement »."
                : "Séance photo terminée : renseignez ci-dessous le temps de pose des images utilisables de cette séance. Si aucune image n’est utilisable, n’ajoutez aucune durée au projet.";
  const startGuidance = blockingSession && blockingSession !== session
    ? blockingSession.execution.status === "in_progress"
      ? "Une autre séance de ce plan est en cours. Sélectionnez-la dans la liste des séances pour la reprendre ou la terminer avant de démarrer une nouvelle séance."
      : "Une autre séance de ce plan reste non confirmée. Sélectionnez-la dans la liste des séances et vérifiez son état avant de démarrer une nouvelle séance."
    : "";
  text("#session-next-step", [startGuidance, nextStep].filter(Boolean).join(" "));
  document.querySelector("#session-credit").hidden = status !== "completed" || !evidence || Boolean(session.credit);
  document.querySelector("#session-apply-credit").disabled = state.sessionBusy || status !== "completed";
  if (status === "completed" && evidence && !session.credit) {
    text("#session-credit-preview", (Number(session.historical_baseline_seconds) > 0 ? `Temps déjà acquis avant vos sessions NightMerit : ${usablePoseDuration(session.historical_baseline_seconds)}. ` : "") + `Temps à ajouter pour cette session : ${usablePoseDuration(Number(evidence.usable_integration_duration))}.`);
    text("#session-credit-intent", `Intent : ${session.acquisition_intent_id}`);
    const mustConfirm = Number(session.historical_baseline_seconds) > 0 && !session.historical_baseline_confirmed;
    document.querySelector("#session-baseline-confirm-wrap").hidden = !mustConfirm;
    document.querySelector("#session-baseline-confirm").checked = false;
  }
  document.querySelector("#session-progress").hidden = !session;
  if (session) {
    text("#session-before-label", session.credit ? "Acquis avant cette session" : "Acquis actuel (avant ajout)");
    text("#session-after-label", session.credit ? "Acquis après cette session" : "Acquis actuel (durée pas encore ajoutée)");
    text("#session-before", usablePoseDuration(session.acquired_before_seconds));
    text("#session-added", usablePoseDuration(session.session_credit_seconds));
    text("#session-after", usablePoseDuration(session.acquired_after_seconds));
    text("#session-current", usablePoseDuration(session.current_acquired_seconds));
    text("#session-remaining", session.target_hours == null ? "objectif non défini" : usablePoseDuration(session.remaining_hours * 3600));
    sessionMessage(!knownStatus ? "État de session non reconnu. Actualisez ou resélectionnez la session."
      : status === "unconfirmed" ? "Session non confirmée : aucune action disponible."
      : status === "interrupted" ? "Session interrompue : aucun crédit."
      : noRetainedImages(session) ? "Aucune image retenue : résultat enregistré, aucun crédit."
      : session.credit ? "Cette durée a été ajoutée à votre projet." : status === "completed" ? "Séance photo terminée."
      : status === "in_progress" ? "Session en cours." : "Session prête à démarrer.",
      {error: !knownStatus || status === "unconfirmed", success: Boolean(session.credit) || status === "completed"});
  } else sessionMessage(!state.missionConditionsReady ? "Lecture des sessions enregistrées…"
    : state.sessions.length ? "Choisissez une session enregistrée dans la liste pour la retrouver."
    : "Aucune séance photo enregistrée pour ce plan.");
  renderObservationLinkage();
  renderGuardianRenewal();
}

async function reloadSessions({ selectId = null, readGuardian = true, resumeExisting = false } = {}) {
  const missionId = state.acceptedMission?.mission_id;
  if (!missionId) return;
  const response = await sessionFetch(`/v1/missions/${encodeURIComponent(missionId)}/executions`);
  if (!response.ok) throw new Error("session_read_unavailable");
  const sessions = await response.json();
  if (state.acceptedMission?.mission_id !== missionId) return;
  state.sessions = sessions;
  state.missionConditionsReady = true;
  const pending = JSON.parse(localStorage.getItem(SESSION_PENDING_KEY) || "null");
  const candidate = selectId || (pending?.mission_id === missionId ? pending.execution_id : null);
  const explicitlySelectedExecutionId = state.fieldObservationSelectedExecutionId;
  const unfinished = sessions.filter(item => ["in_progress", "unconfirmed"].includes(item.execution.status));
  const resumed = resumeExisting ? (unfinished.length === 1 ? unfinished[0]
    : unfinished.length === 0 && sessions.length === 1 ? sessions[0] : null) : null;
  state.activeSessionId = sessions.some((item) => item.execution.execution_id === candidate)
    ? candidate : sessions.some((item) => item.execution.execution_id === state.activeSessionId)
      ? state.activeSessionId : resumed?.execution.execution_id || null;
  state.fieldObservationSelectedExecutionId = sessions.some(
    (item) => item.execution.execution_id === explicitlySelectedExecutionId,
  ) ? explicitlySelectedExecutionId : null;
  if (pending?.mission_id === missionId && sessions.some((item) => item.execution.execution_id === pending.execution_id)) {
    localStorage.removeItem(SESSION_PENDING_KEY);
  }
  renderSession();
  syncFieldObservationContext();
  if (readGuardian) {
    try { await readGuardianRenewal(); } catch (_) { renderGuardianRenewal(); }
  }
}

async function sessionCommand(command, { transition = false } = {}) {
  if (state.sessionBusy || guardianUI.pending || !state.acceptedMission?.mission_id) return;
  const baselineConfirmed = document.querySelector("#session-baseline-confirm").checked;
  state.sessionBusy = true;
  state.sessionWriteAttempted = false;
  state.sessionWriteUncertain = false;
  document.querySelectorAll(".session-panel button").forEach((button) => { button.disabled = true; });
  const missionId = state.acceptedMission.mission_id;
  try {
    // The transition reads its exact Guardian status once, immediately before POST.
    await reloadSessions({readGuardian: !transition});
    await command(missionId, baselineConfirmed);
    await reloadSessions();
  } catch (error) {
    try {
      // Do not repeat a failed preflight Guardian read. After a write, reconcile.
      await reloadSessions({readGuardian: !transition || state.sessionWriteAttempted});
      sessionMessage(state.sessionWriteUncertain
        ? "État relu après une réponse incertaine. Vérifiez la session avant de poursuivre."
        : state.sessionWriteAttempted && error?.status ? sessionRefusalMessage(error)
        : error?.message === "manual_start_context_changed"
          ? "Le contexte du plan ou de la séance a changé. Réexaminez le plan avant de déclarer un démarrage."
        : "Lecture ou reprise échouée. État actuel relu ; vérifiez avant de poursuivre.", {error: true});
    } catch (_readError) {
      sessionMessage(state.sessionWriteAttempted && error?.status
        ? `${sessionRefusalMessage(error)} Lecture impossible ; rechargez la page.`
        : "Lecture impossible. Rechargez la page avant une nouvelle action.", {error: true});
    }
  } finally {
    state.sessionBusy = false;
    state.sessionWriteAttempted = false;
    state.sessionWriteUncertain = false;
    document.querySelectorAll(".session-panel button").forEach((button) => { button.disabled = false; });
    document.querySelector("#session-apply-credit").disabled = currentSession()?.execution.status !== "completed";
    updateMissionConditionsControl();
    renderGuardianRenewal();
  }
}

async function postSession(url, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  state.sessionWriteAttempted = true;
  state.sessionWriteUncertain = true;
  const response = await sessionFetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...extraHeaders }, body: payload });
  if (!response.ok) {
    state.sessionWriteUncertain = false;
    throw await sessionHttpError(response);
  }
  const result = await response.json();
  state.sessionWriteUncertain = false;
  return result;
}

async function sessionHttpError(response) {
  const error = new Error("session_command_refused");
  error.status = response.status;
  try {
    const result = await response.json();
    error.code = result.code || result.detail?.code;
    error.executionCommit = result.execution_commit;
    error.guardianPublication = result.guardian_publication;
  } catch (_ignored) { /* status remains authoritative */ }
  return error;
}

function sessionRefusalMessage(error) {
  if (error.executionCommit) return `Exécution : ${error.executionCommit === "committed" ? "transition enregistrée" : error.executionCommit === "not_committed" || error.executionCommit === "not_attempted" ? "transition non enregistrée" : "résultat incertain"}. Synchronisation Guardian : ${error.guardianPublication === "failed" ? "échouée" : "non confirmée"}. Vérifiez l’état avant de poursuivre.`;
  if (error.code === "intent_progress_persistence_unavailable") return "Enregistrement de la progression non confirmé. Vérifiez l’état relu avant de réessayer.";
  if (error.status === 409) return "Action refusée : la session ou le profil a changé. État actuel relu ; vérifiez avant de poursuivre.";
  if (error.status === 422) return "Action refusée : transition ou données invalides. Corrigez la saisie avant de poursuivre.";
  if (error.status === 503) return "Action impossible : données enregistrées incohérentes ou service indisponible. Rechargez la page.";
  return `Action refusée par le serveur (${error.status}). État actuel relu.`;
}

// A manual declaration is not weather clearance or a hardware command.
const manualStartUI = {pending: null};

function manualStartWeather(accepted = state.acceptedMission) {
  const check = state.missionWeatherChecks[accepted?.mission_id];
  const trust = check?.trust;
  const age = trust && Number.isFinite(check.receivedAt)
    ? (performance.now() - check.receivedAt) / 60000 + (trust.snapshot_age_minutes ?? Infinity) : Infinity;
  const expired = age > (trust?.maximum_age_minutes ?? 90);
  const sameSite = check?.siteFingerprint === decisionSiteFingerprint() && !state.decisionSiteReloadRequired;
  const simulated = /simul|fixture|demo/i.test(trust?.provider || "");
  const confirmed = check?.status === "favorable" && sameSite && Number.isFinite(age)
    && Number.isFinite(trust?.maximum_age_minutes ?? 90) && !expired && !simulated
    && trust?.validation_status === "validated" && trust?.freshness_status === "fresh";
  const reason = !check ? "Aucune vérification disponible pour cette ouverture de NightMerit."
    : check.failed ? "La dernière vérification n’a pas abouti. Aucun nouveau résultat météo n’a été obtenu."
    : !sameSite ? "Le site a changé : cette vérification ne confirme pas le site actuel."
    : expired && trust ? "Cette vérification météo a vieilli : les conditions restent à revérifier."
    : check.summary || "Le statut météo ne permet pas de confirmer ce plan.";
  return {confirmed, reason, check, refused: sameSite ? check?.lastRefusal : null};
}

function manualStartAllowed() {
  const status = currentSession()?.execution?.status;
  return Boolean(state.acceptedMission?.mission && state.missionConditionsReady && ui.mission.open
    && !state.requestingRecommendation && !state.sessionWriteUncertain && !state.decisionSiteReloadRequired
    && (!status || ["not_started", "completed", "interrupted"].includes(status))
    && !state.sessions.some(item => ["in_progress", "unconfirmed"].includes(item.execution?.status)));
}

function manualStartContext() {
  return JSON.stringify({mission: state.acceptedMission, site: decisionSiteFingerprint(),
    configurationGeneration: state.configurationGeneration, siteGeneration: state.decisionSiteGeneration,
    revision: state.configuration?.profile_revision, draft: state.configurationDraft,
    selectedProject: state.selectedProjectId, acceptance: state.pendingAcceptanceAttempt,
    acceptanceBlocked: state.acceptanceBlocked, view: state.view, viewRevision: state.viewRevision,
    weather: manualStartWeather()});
}

function captureManualStart() {
  return {context: manualStartContext(), session: JSON.stringify(currentSession() || null),
    selectedId: state.activeSessionId, unconfirmed: !manualStartWeather().confirmed};
}

function requireManualStartContext(attempt, {createdId = null} = {}) {
  const session = currentSession();
  const selectionMatches = createdId
    ? state.activeSessionId === createdId && session?.execution?.execution_id === createdId
      && session.execution.status === "not_started"
    : state.activeSessionId === attempt.selectedId && JSON.stringify(session || null) === attempt.session;
  if (!manualStartAllowed() || manualStartContext() !== attempt.context || !selectionMatches) {
    throw new Error("manual_start_context_changed");
  }
}

function closeManualStart() {
  manualStartUI.pending = null;
  const dialog = document.querySelector("#manual-start-dialog");
  if (dialog.open) dialog.close();
  if (ui.mission.open) document.querySelector("#session-start").focus();
}

function requestManualStart() {
  if (state.sessionBusy || guardianUI.pending || !manualStartAllowed() || guardUnresolvedAcceptance()) return;
  const attempt = captureManualStart();
  if (!attempt.unconfirmed) { void runManualStart(attempt); return; }
  const weather = manualStartWeather();
  const accepted = state.acceptedMission;
  const zone = missionTimezone(accepted.mission, accepted);
  manualStartUI.pending = attempt;
  text("#manual-start-title", weather.refused ? "Dernière vérification défavorable" : "Météo non confirmée");
  text("#manual-start-plan", savedMissionLabel(accepted));
  text("#manual-start-reason", weather.reason);
  text("#manual-start-date", weather.check?.checkedAt
    ? `Vérification du ${missionDateTimeLabel(weather.check.checkedAt, zone)}.`
    : "Aucune date de vérification disponible.");
  text("#manual-start-refusal", weather.refused
    ? `${weather.refused.reason} Vérification du ${missionDateTimeLabel(weather.refused.checkedAt, zone)}. ${weather.check?.failed ? "Ce refus n’a pas été réévalué. " : ""}Le refus et son motif restent conservés. Déclarer une séance manuelle ne signifie pas que NightMerit recommande de photographier.` : "");
  document.querySelector("#manual-start-refusal").hidden = !weather.refused;
  document.querySelector("#manual-start-recheck").disabled = state.sessions.some(item =>
    ["in_progress", "unconfirmed"].includes(item.execution?.status));
  document.querySelector("#manual-start-dialog").showModal();
  document.querySelector("#manual-start-cancel").focus();
}

async function runManualStart(attempt) {
  let startedId = null;
  // sessionCommand retains canonical rereads, concurrency and Guardian checks.
  await sessionCommand(async missionId => {
    requireManualStartContext(attempt);
    startedId = await startSession(missionId, attempt);
  }, {transition: true});
  if (attempt.unconfirmed && startedId && manualStartContext() === attempt.context
      && currentSession()?.execution?.execution_id === startedId
      && currentSession()?.execution?.status === "in_progress" && !state.sessionWriteUncertain) {
    sessionMessage("Début de séance déclaré. La météo reste non confirmée. Aucun temps de pose ajouté.", {success: true});
  }
}

async function startSession(missionId, attempt) {
  requireManualStartContext(attempt);

  let session = currentSession();
  if (session?.execution.status !== "not_started") {
    const pending = JSON.parse(localStorage.getItem(SESSION_PENDING_KEY) || "null");
    const executionId = pending?.mission_id === missionId ? pending.execution_id : crypto.randomUUID();
    localStorage.setItem(SESSION_PENDING_KEY, JSON.stringify({ mission_id: missionId, execution_id: executionId }));
    const lookup = await sessionFetch(`/v1/executions/${encodeURIComponent(executionId)}/session`);
    requireManualStartContext(attempt);
    if (lookup.status === 404) await postSession("/v1/executions", { execution_id: executionId, mission_id: missionId });
    else if (!lookup.ok) throw await sessionHttpError(lookup);
    await reloadSessions({ selectId: executionId, readGuardian: false });
    session = currentSession();
    requireManualStartContext(attempt, {createdId: executionId});
  }
  if (session?.execution.status === "not_started") {
    const headers = await guardianTransitionHeaders(session.execution.execution_id);
    requireManualStartContext(attempt, {createdId: session.execution.execution_id});
    await postSession("/v1/execution-transitions", {
      execution_id: session.execution.execution_id, mission_id: missionId,
      status: "in_progress", actual_start: new Date().toISOString(), actual_end: null, actual_duration: null,
    }, headers);
    return session.execution.execution_id;
  }
  return null;
}

async function closeSession(missionId, status) {
  const session = currentSession();
  if (session?.execution.status !== "in_progress") return;
  const end = new Date();
  const start = new Date(session.execution.actual_start);
  await postSession("/v1/execution-transitions", {
    execution_id: session.execution.execution_id, mission_id: missionId, status,
    actual_start: session.execution.actual_start, actual_end: end.toISOString(),
    actual_duration: Math.max(0, (end.getTime() - start.getTime()) / 1000),
  }, await guardianTransitionHeaders(session.execution.execution_id));
}

async function recordSessionNoImages() {
  const session = currentSession();
  if (session?.execution.status !== "completed" || session.credit
      || usableEvidence(session) || noRetainedImages(session)) return;
  const key = `astropilot.pendingNoImages.${session.execution.execution_id}`;
  // Keep the entire request stable if a response is lost and the user retries.
  const payload = JSON.parse(localStorage.getItem(key) || "null") || {
    evidence_id: crypto.randomUUID(), execution_id: session.execution.execution_id,
    category: "acquisition", observed_at: new Date().toISOString(), source: "user",
    usable_integration_duration: 0,
  };
  localStorage.setItem(key, JSON.stringify(payload));
  await postSession("/v1/outcome-evidence", payload);
  localStorage.removeItem(key);
}

async function recordSessionEvidence() {
  const session = currentSession();
  if (session?.execution.status !== "completed" || usableEvidence(session)) return;
  const seconds = sessionEvidenceDuration();
  if (seconds == null) {
    sessionMessage(document.querySelector("#session-duration-method").value === "frames"
      ? "Indiquez un nombre entier de clichés conservés supérieur à zéro et une durée par cliché supérieure à zéro."
      : "Saisissez une durée utilisable positive en heures, minutes et secondes (minutes de 0 à 59 ; secondes de 0 à moins de 60).", {error: true});
    return;
  }
  const key = `astropilot.pendingEvidence.${session.execution.execution_id}`;
  const saved = JSON.parse(localStorage.getItem(key) || "null");
  const evidenceId = saved?.evidence_id || crypto.randomUUID();
  localStorage.setItem(key, JSON.stringify({ evidence_id: evidenceId, minutes: seconds / 60, seconds, method: document.querySelector("#session-duration-method").value, frames: document.querySelector("#session-retained-frames").value, frame_seconds: document.querySelector("#session-frame-seconds").value }));
  const lookup = await fetch(`/v1/executions/${encodeURIComponent(session.execution.execution_id)}/session`);
  if (!lookup.ok) throw await sessionHttpError(lookup);
  const canonical = await lookup.json();
  if (canonical.evidence.some((item) => item.evidence_id === evidenceId || Number(item.usable_integration_duration) > 0)) return;
  await postSession("/v1/outcome-evidence", {
    evidence_id: evidenceId, execution_id: session.execution.execution_id,
    category: "acquisition", observed_at: new Date().toISOString(), source: "user",
    usable_integration_duration: seconds,
  });
}

async function creditSession(_missionId, confirmed) {
  const session = currentSession();
  if (session?.execution.status !== "completed") {
    sessionMessage("Seule une session terminée peut ajouter une durée à votre avancement : aucun crédit pour cette session.", {error: true});
    return;
  }
  const evidence = usableEvidence(session);
  if (!evidence || session.credit) return;
  const mustConfirm = Number(session.historical_baseline_seconds) > 0 && !session.historical_baseline_confirmed;
  if (mustConfirm && !confirmed) {
    sessionMessage("Confirmez la valeur historique affichée avant de créditer.", {error: true});
    return;
  }
  await postSession(`/v1/executions/${encodeURIComponent(session.execution.execution_id)}/intent-progress-credit`, {
    expected_revision: session.profile_revision, evidence_ids: [evidence.evidence_id],
    confirm_historical_baseline: mustConfirm && confirmed,
  });
}

const OBSERVATION_CHOICES = Object.freeze({
  clouds: Object.freeze(["clear", "few", "partly_cloudy", "mostly_cloudy", "overcast"]),
  transparency: Object.freeze(["poor", "fair", "good", "excellent"]),
});
const OBSERVATION_WIND_STRENGTH = Object.freeze({none:"Aucun", light:"Faible", moderate:"Modéré", strong:"Fort", unknown:"Je ne sais pas"});
const OBSERVATION_WIND_IMPACT = Object.freeze({none:"Aucune gêne constatée", vibrations:"Vibrations du matériel", elongated_stars:"Étoiles déformées", impossible:"Séance impossible", unknown:"Je ne sais pas"});
const OBSERVATION_SEEING_CHOICES = Object.freeze(["poor", "fair", "good", "excellent"]);
const OBSERVATION_STOP_REASONS = Object.freeze([
  "completed", "clouds", "dew", "wind", "technical", "target_lost", "user", "daylight", "not_started", "other",
]);
const OBSERVATION_SURFACE_INPUTS = Object.freeze({
  dry: 'input[name="observation-surface"][value="dry"]',
  damp: 'input[name="observation-surface"][value="damp"]',
  dew_present: 'input[name="observation-surface"][value="dew_present"]',
});
const OBSERVATION_IDENTITY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const PENDING_FIELD_OBSERVATION_VERSION = 2;
const FIELD_OBSERVATION_LOCK_KEY = "astropilot.fieldObservationLock";
const FIELD_OBSERVATION_LOCK_VERSION = 2;
const FIELD_OBSERVATION_PENDING_PREFIX = "astropilot.pendingFieldObservation.";
const FIELD_OBSERVATION_WEB_LOCK_NAME = "astropilot.fieldObservationLock.acquire";
let fieldObservationOperationGeneration = 0;
let activeFieldObservationOperation = null;


let recentDecisionsGeneration = 0;
function invalidateRecentDecisions() { recentDecisionsGeneration += 1; }
function recentDecisionsFingerprint() {
  return JSON.stringify([state.fieldObservationAnchorContext, observationContext(state.fieldObservationAnchorContext?.source),
    siteConfigurationIdentity(), siteTimezone(), document.querySelector("#observation-observed-at").value,
    state.currentDecision?.decision_id, state.fieldObservationSelectedExecutionId,
    state.fieldObservationDraftContext, state.fieldObservationLock]);
}
function historicalTimeNeedsConfirmation() {
  if (state.fieldObservationDraftContext?.execution_id || state.fieldObservationLock) return false;
  if (!state.fieldObservationDecisionConfirmationRequired) return false;
  if (!state.fieldObservationDecisionConfirmedAt) return true;
  try {
    const timezone = state.fieldObservationDraftContext.timezone;
    return Math.abs(Date.parse(localDateTimeToUtc(document.querySelector("#observation-observed-at").value, timezone))
      - Date.parse(localDateTimeToUtc(state.fieldObservationDecisionConfirmedAt, timezone))) > 30 * 60 * 1000;
  } catch (_) { return true; }
}
function renderRecentDecisions() {
  const section = document.querySelector("#observation-associated-decision");
  if (!section) return;
  const context = state.fieldObservationDraftContext;
  const blocked = Boolean(context?.execution_id || state.fieldObservationLock || state.observationBusy || state.fieldObservationContextInvalid);
  document.querySelector("#observation-choose-decision").disabled = blocked;
  document.querySelector("#observation-associated-label").textContent = context?.execution_id
    ? "Décision imposée par la session" : context?.historical ? "Décision récente choisie" : "Décision courante";
  const catalogue = state.recentDecisions;
  document.querySelector("#observation-decision-catalogue").hidden = !catalogue?.open;
  const keep = document.querySelector("#observation-keep-decision");
  keep.disabled = blocked || !context?.decision_id;
  keep.textContent = "Conserver cette décision";
  const back = document.querySelector("#observation-return-current-decision");
  back.hidden = !state.fieldObservationAnchorContext?.decision_id || !context || context.decision_id === state.fieldObservationAnchorContext.decision_id;
  back.disabled = blocked;
  const list = document.querySelector("#observation-decision-candidates");
  list.replaceChildren();
  for (const candidate of catalogue?.items || []) {
    const button = document.createElement("button");
    button.type = "button";
    let date = "inconnue";
    try { if (candidate.retrieved_at_utc != null) date = new NightMeritTime.DateTimeFormat("fr-CH", {timeZone: context.timezone, dateStyle: "short", timeStyle: "short"}).format(new Date(candidate.retrieved_at_utc)); } catch (_) {}
    button.textContent = `Prévision récupérée le ${date} · Site configuré`
      + (candidate.decision_status != null ? ` · ${candidate.decision_status}` : "")
      + (candidate.target != null ? ` · ${candidate.target}` : "") + ` · …${candidate.decision_id.slice(-6)}`;
    button.disabled = blocked;
    button.addEventListener("click", () => selectRecentDecision(candidate));
    list.appendChild(button);
  }
  document.querySelector("#observation-more-decisions").hidden = !catalogue?.cursor;
  for (const id of ["observation-more-decisions", "observation-retry-decisions", "observation-extend-decisions"]) {
    document.querySelector(`#${id}`).disabled = blocked;
  }
}
async function loadRecentDecisions(more = false) {
  const catalogue = state.recentDecisions;
  if (!catalogue?.open || state.fieldObservationDraftContext?.execution_id || state.fieldObservationLock
      || state.fieldObservationContextInvalid || state.observationBusy) return;
  const generation = ++recentDecisionsGeneration;
  const fingerprint = recentDecisionsFingerprint();
  const current = () => generation === recentDecisionsGeneration && ui.observation.open
    && catalogue === state.recentDecisions && catalogue.open && fingerprint === recentDecisionsFingerprint();
  if (!more) { catalogue.items = []; catalogue.cursor = null; }
  renderRecentDecisions();
  const message = document.querySelector("#observation-catalogue-status");
  message.textContent = "Chargement des décisions…";
  try {
    const observed = Date.parse(localDateTimeToUtc(document.querySelector("#observation-observed-at").value, siteTimezone()));
    const site = state.configuration.site;
    const query = new URLSearchParams({latitude: site.latitude, longitude: site.longitude,
      retrieved_from: new Date(observed - 24 * 3600000 * catalogue.extension).toISOString(),
      retrieved_to: new Date(observed + 12 * 3600000 * catalogue.extension).toISOString(), limit: 20});
    if (more && catalogue.cursor) query.set("cursor", catalogue.cursor);
    const result = await fieldObservationNetworkRequest(`/v1/decisions/recent?${query}`, {}, async response => {
      if (!response.ok) { const error = new Error("catalogue"); error.status = response.status; throw error; }
      return response.json();
    });
    if (!current()) return;
    if (!Array.isArray(result.items) || result.items.some(item => typeof item?.decision_id !== "string" || !item.decision_id)) throw new Error("invalid_catalogue");
    catalogue.items = [...(more ? catalogue.items : []), ...result.items]
      .filter((item, index, all) => all.findIndex(other => other.decision_id === item.decision_id) === index);
    catalogue.cursor = result.next_cursor || null;
    catalogue.complete = (!more || catalogue.complete !== false) && result.complete !== false;
    message.textContent = (!catalogue.items.length ? "Aucune décision trouvée dans cette période. " : "")
      + (catalogue.complete === false ? "Catalogue incomplet : certains documents n’ont pas pu être lus."
        : catalogue.items.length ? "Choisissez explicitement une décision ou conservez celle associée." : "");
    renderRecentDecisions();
  } catch (error) {
    if (!current()) return;
    message.textContent = {503: "Catalogue indisponible sur cet appareil ou momentanément indisponible",
      409: "La liste a changé. Rechargez les décisions", 422: "La période ou les critères de recherche sont invalides"}[error.status]
      || "Impossible de charger les décisions. Vérifiez l’heure et le fuseau du site puis réessayez.";
    if (catalogue.complete === false) {
      message.textContent += " · Catalogue incomplet : certains documents n’ont pas pu être lus.";
    }
    catalogue.cursor = null;
    renderRecentDecisions();
  }
}
function openRecentDecisions() {
  if (state.fieldObservationDraftContext?.execution_id || state.fieldObservationLock || state.fieldObservationContextInvalid) return;
  state.recentDecisions.open = true;
  state.fieldObservationDecisionConfirmationRequired = true;
  updateFieldObservationSubmitState();
  loadRecentDecisions();
}
async function selectRecentDecision(candidate) {
  if (state.fieldObservationLock || state.fieldObservationDraftContext?.execution_id || state.fieldObservationContextInvalid || state.observationBusy) return;
  const generation = ++recentDecisionsGeneration;
  const fingerprint = recentDecisionsFingerprint();
  const context = Object.freeze({...state.fieldObservationDraftContext, decision_id: candidate.decision_id,
    execution_id: null, mission_id: null, historical: true, night_date: candidate.night_date ?? null});
  try {
    const valid = await canonicalFieldObservationContextAvailable(context);
    if (generation !== recentDecisionsGeneration || !ui.observation.open || fingerprint !== recentDecisionsFingerprint()) return;
    if (!valid) throw new Error("invalid_context");
    state.fieldObservationDraftContext = context;
    state.fieldObservationDecisionConfirmationRequired = true;
    state.fieldObservationDecisionConfirmedAt = document.querySelector("#observation-observed-at").value;
    invalidateRecentDecisions();
    renderObservationLinkage();
    renderRecentDecisions();
    loadSavedFieldObservations(context);
    updateFieldObservationSubmitState();
  } catch (_) {
    if (generation === recentDecisionsGeneration && ui.observation.open && fingerprint === recentDecisionsFingerprint()) {
      document.querySelector("#observation-catalogue-status").textContent = "Décision indisponible. Votre saisie est conservée. Réessayez.";
    }
  }
}
function confirmFieldObservationDecision() {
  if (state.fieldObservationLock || state.fieldObservationDraftContext?.execution_id || state.fieldObservationContextInvalid || state.observationBusy) return;
  state.fieldObservationDecisionConfirmedAt = document.querySelector("#observation-observed-at").value;
  state.recentDecisions.open = false;
  invalidateRecentDecisions();
  updateFieldObservationSubmitState();
}
function returnToCurrentFieldObservationDecision() {
  if (state.fieldObservationLock || state.fieldObservationDraftContext?.execution_id || state.fieldObservationContextInvalid || state.observationBusy) return;
  const anchor = state.fieldObservationAnchorContext;
  if (!anchor?.decision_id || !sameFieldObservationContext(anchor, observationContext(anchor.source))) return;
  state.fieldObservationDraftContext = Object.freeze({...anchor, historical: false});
  confirmFieldObservationDecision();
  renderObservationLinkage();
  loadSavedFieldObservations(state.fieldObservationDraftContext);
}
function observedAtChanged() {
  if (ui.observation.open && state.fieldObservationDraftContext) renderObservationLinkage();
  invalidateRecentDecisions();
  if (!state.recentDecisions) return;
  state.recentDecisions.cursor = null;
  state.recentDecisions.extension = 1;
  try {
    if (Math.abs(Date.parse(localDateTimeToUtc(document.querySelector("#observation-observed-at").value, siteTimezone()))
        - Date.parse(localDateTimeToUtc(state.fieldObservationInitialObservedAt, siteTimezone()))) > 30 * 60000
        && !state.fieldObservationDraftContext?.execution_id && !state.fieldObservationLock) {
      state.recentDecisions.open = true;
      state.fieldObservationDecisionConfirmationRequired = true;
    }
  } catch (_) {}
  if (historicalTimeNeedsConfirmation() && !state.fieldObservationLock) {
    state.fieldObservationDecisionConfirmedAt = null;
    state.recentDecisions.open = true;
  }
  updateFieldObservationSubmitState();
  renderRecentDecisions();
  if (state.recentDecisions.open) loadRecentDecisions();
}

function renderObservationLinkage() {
  const element = document.querySelector("#observation-linkage");
  if (!element) return;
  const context = state.fieldObservationDraftContext;
  const session = currentSession();
  const mission = state.acceptedMission?.mission;
  if (context?.execution_id && session?.execution.execution_id === context.execution_id
      && session.mission_id === context.mission_id) {
    const target = mission?.target || "ce projet";
    const filter = mission?.selected_filter?.name || mission?.selected_filter?.filter_type;
    const started = session.execution.actual_start
      ? ` · démarrée le ${missionDateTimeLabel(session.execution.actual_start, context.timezone)}` : "";
    element.textContent = `Ce relevé sera lié à la session de ${target}${filter ? ` · ${filter}` : ""}${started}.`;
  } else {
    element.textContent = context?.execution_id
      ? "Ce relevé sera lié à la session choisie."
      : "Relevé météo indépendant · aucune session photo associée.";
  }
  const night = context?.night_date ? ` · nuit du ${context.night_date}` : "";
  text("#observation-context-decision", context
    ? `Décision associée${night}` : "Décision indisponible");
  const timeSummary = document.querySelector("#observation-time-summary");
  if (timeSummary) timeSummary.textContent = `${document.querySelector("#observation-observed-at").value.replace("T", " · ")} · ${context?.timezone || "Fuseau indisponible"}`;
}

function siteTimezone() {
  const timezone = state.configuration?.site?.timezone;
  return typeof timezone === "string" && timezone.trim() ? timezone.trim() : null;
}

function siteConfigurationIdentity() {
  const site = state.configuration?.site;
  if (!site) return null;
  return JSON.stringify({
    site_id: site.site_id || site.id || null,
    site_revision: site.site_revision ?? site.revision ?? null,
    name: site.name || null,
    latitude: site.latitude ?? null,
    longitude: site.longitude ?? null,
    timezone: siteTimezone(),
    bortle: site.bortle ?? null,
  });
}

const DECISION_SITE_STORAGE_KEY = "astropilot.decisionSite";
function decisionSiteFingerprint(site = state.configuration?.site) {
  if (!Number.isFinite(site?.latitude) || !Number.isFinite(site?.longitude)) return null;
  return JSON.stringify([site.latitude, site.longitude,
    typeof site.timezone === "string" && site.timezone.trim() ? site.timezone.trim() : null]);
}
// Every configuration request supersedes older reads, writes and recovery responses.
// View revision revokes navigation ownership even after leaving and returning to a view.
function beginConfigurationOperation() {
  state.configurationGeneration = (state.configurationGeneration || 0) + 1;
  state.configurationInFlightGeneration = state.configurationGeneration;
  state.configurationNavigationOwner = {generation: state.configurationGeneration,
    view: state.view, revision: state.viewRevision || 0};
  return state.configurationGeneration;
}
function configurationOwnsNavigation(generation) {
  const owner = state.configurationNavigationOwner;
  return owner?.generation === generation && owner.view === state.view
    && owner.revision === (state.viewRevision || 0);
}
function completeConfigurationLoading(payload) {
  showFormError("");
  if (payload.needs_configuration_confirmation) {
    showFormError("Votre profil historique est conservé. Confirmez la qualité du ciel (Bortle) pour activer les recommandations ; aucune réinitialisation n’est nécessaire.");
    setView("site");
  } else setView(payload.configured ? "availability" : "site");
}
function finishConfigurationOperation(generation) {
  if (state.configurationInFlightGeneration === generation) state.configurationInFlightGeneration = null;
}
function configurationOperationIsCurrent(generation) {
  return generation === state.configurationGeneration;
}
function installCurrentConfiguration(payload, generation) {
  if (!configurationOperationIsCurrent(generation)) return false;
  initializeConfiguration(payload);
  state.decisionSiteReloadRequired = false;
  state.configurationInFlightGeneration = null;
  syncFieldObservationContext();
  return true;
}
function acceptedMissionMatchesSite() {
  const mission = state.acceptedMission;
  return !state.decisionSiteReloadRequired && !!decisionSiteFingerprint()
    && Number.isInteger(mission?.acceptedSiteGeneration)
    && mission.acceptedSiteGeneration === state.decisionSiteGeneration
    && mission?.acceptedSiteFingerprint === decisionSiteFingerprint();
}
// A restored mission can authorize observation capture only after its archived
// requested site was checked. This does not authorize a new mission or analysis.
function restoredMissionObservationMatchesSite() {
  const mission = state.acceptedMission;
  const proof = mission?.observationSiteProof;
  return mission?.source === "persisted" && !state.decisionSiteReloadRequired
    && !!decisionSiteFingerprint() && proof?.fingerprint === decisionSiteFingerprint()
    && proof?.siteGeneration === state.decisionSiteGeneration
    && proof?.configurationGeneration === state.configurationGeneration;
}
function currentDecisionMatchesSite() {
  const fingerprint = decisionSiteFingerprint();
  if (state.decisionSiteReloadRequired || !fingerprint || state.currentDecisionSiteFingerprint !== fingerprint) return false;
  const trust = state.currentDecision?.weather_trust;
  if (!trust) return true; // The locally captured Tonight fingerprint is authoritative without evidence.
  return trust.requested_latitude === state.configuration.site.latitude
    && trust.requested_longitude === state.configuration.site.longitude
    && (!trust.timezone || trust.timezone === siteTimezone());
}
function invalidateCurrentDecisionForSiteChange() {
  const hadSiteContext = Boolean(state.configuration?.configured || state.currentDecision || state.acceptedMission || state.fieldObservationLock);
  beginConfigurationOperation();
  state.configurationInFlightGeneration = null;
  state.decisionSiteGeneration = (state.decisionSiteGeneration || 0) + 1;
  state.currentDecision = null;
  state.currentDecisionSiteFingerprint = null;
  state.fieldObservationSelectedExecutionId = null;
  invalidateRecentDecisions();
  if (state.recentDecisions) state.recentDecisions = {open: false, items: [], cursor: null, extension: 1};
  ui.addObservationMessage.hidden = true;
  ui.addObservationDecision.hidden = true;
  text("#current-decision-site-warning", hadSiteContext ? "Le site ou son fuseau a changé. Préparez à nouveau votre nuit avant une observation immédiate, ou choisissez explicitement une décision récente." : "");
  syncFieldObservationContext(); // Preserve draft, pending payload and UUID; block the old editor.
}
async function handleDecisionSiteStorageEvent(event) {
  event = globalThis.NightMeritStorageEvent ? globalThis.NightMeritStorageEvent(event) : event;
  if (!event) return;
  if (event.key !== DECISION_SITE_STORAGE_KEY && event.key !== null) return;
  if (state.configuration && event.key !== null && event.newValue === decisionSiteFingerprint()
      && !state.decisionSiteReloadRequired
      && state.configurationInFlightGeneration == null) return; // No superseding reload can still install another site.
  state.decisionSiteReloadRequired = true;
  clearAcceptedMission();
  invalidateCurrentDecisionForSiteChange();
  const generation = beginConfigurationOperation();
  try {
    const response = await fetch("/v1/configuration");
    if (!response.ok) throw new Error("configuration_reload_unavailable");
    const payload = await response.json();
    if (!configurationOperationIsCurrent(generation)) return;
    const ownsLoading = configurationOwnsNavigation(generation) && state.view === "loading_configuration";
    installCurrentConfiguration(payload, generation);
    if (ownsLoading) {
      completeConfigurationLoading(payload);
      if (payload.configured && !payload.needs_configuration_confirmation) await restoreSavedMission();
    }
  } catch (_) {
    if (configurationOperationIsCurrent(generation) && configurationOwnsNavigation(generation)
        && state.view === "loading_configuration") {
      showConfigurationError("La configuration est temporairement inaccessible. Réessayez dans un instant.");
    }
  }
  finally { finishConfigurationOperation(generation); }
}

function observationContext(source) {
  if (state.decisionSiteReloadRequired) return null;
  if (source === "catalogue") return {decision_id: null, execution_id: null, night_date: null,
    source, timezone: siteTimezone(), site_identity: siteConfigurationIdentity(), mission_id: null};
  if (source === "mission"
      ? !(acceptedMissionMatchesSite() || restoredMissionObservationMatchesSite())
      : !currentDecisionMatchesSite()) return null;
  const decision = source === "mission" ? state.acceptedMission : state.currentDecision;
  const decisionId = decision?.decision_id;
  if (!decisionId) return null;
  const selectedExecution = source === "mission"
    && currentSession()?.execution.execution_id === state.fieldObservationSelectedExecutionId
    ? state.fieldObservationSelectedExecutionId : null;
  return {
    decision_id: decisionId,
    execution_id: selectedExecution,
    night_date: decision?.night_date || decision?.mission?.night_date || state.currentDecision?.night_date || null,
    source,
    timezone: siteTimezone(),
    site_identity: siteConfigurationIdentity(),
    mission_id: source === "mission" ? decision?.mission_id || decision?.mission?.mission_id || null : null,
  };
}

function activeObservationContext() {
  const source = state.fieldObservationAnchorContext?.source || state.fieldObservationDraftContext?.source;
  const active = source ? observationContext(source) : null;
  if (state.fieldObservationAnchorContext && sameFieldObservationContext(state.fieldObservationAnchorContext, active)) {
    return state.fieldObservationDraftContext;
  }
  return state.fieldObservationAnchorContext ? null : active;
}

function setFieldObservationEditorDisabled(disabled) {
  for (const control of document.querySelector("#field-observation-form").querySelectorAll("input, select, button")) {
    if (!state.observationBusy
        && ["observation-reconcile", "observation-refresh-context", "observation-abandon-pending"].includes(control.id)) continue;
    control.disabled = disabled;
  }
}

function fieldObservationContextKey(context) {
  return context?.decision_id
    ? pendingObservationKey(context.decision_id, context.execution_id || null) : null;
}

function fieldObservationLockMatchesDraft(lock, context) {
  return lock?.status === "pending"
    && !lock.persistence_missing
    && lock.key === fieldObservationContextKey(context)
    && sameFieldObservationContext(lock.context, context)
    && lock.pending?.snapshot === fieldObservationSnapshot();
}

function fieldObservationEditorBlocked() {
  const context = state.fieldObservationDraftContext;
  const key = fieldObservationContextKey(context);
  return !context
    || !webLocksAvailable()
    || state.fieldObservationInventoryReady === false
    || state.fieldObservationContextInvalid
    || !sameFieldObservationContext(context, activeObservationContext())
    || (key !== null && state.invalidFieldObservationContextKey === key)
    || Boolean(state.fieldObservationLock && !fieldObservationLockMatchesDraft(state.fieldObservationLock, context));
}

function updateFieldObservationSubmitState() {
  const blocked = fieldObservationEditorBlocked();
  const lock = state.fieldObservationLock;
  const hardBlocked = blocked && (!lock || state.fieldObservationContextInvalid
    || !sameFieldObservationContext(state.fieldObservationDraftContext, activeObservationContext())
    || lock.status !== "pending" || lock.persistence_missing);
  setFieldObservationEditorDisabled(hardBlocked);
  document.querySelector("#observation-save").disabled = blocked || !state.fieldObservationDraftContext?.decision_id
    || state.observationBusy || historicalTimeNeedsConfirmation();
  const reconcile = document.querySelector("#observation-reconcile");
  const refresh = document.querySelector("#observation-refresh-context");
  const abandon = document.querySelector("#observation-abandon-pending");
  if (reconcile) reconcile.hidden = !lock || ["invalid", "unreadable", "multiple_pending", "corrupt_pending", "persistence_missing", "inconsistent_persistence", "migration_requires_web_locks", "migration_failed"].includes(lock.status);
  if (refresh) refresh.hidden = lock?.status !== "invalid";
  if (abandon) abandon.hidden = !lock || ["multiple_pending", "corrupt_pending", "persistence_missing", "inconsistent_persistence", "migration_requires_web_locks", "migration_failed"].includes(lock.status);
  if (reconcile) reconcile.disabled = state.observationBusy || reconcile.hidden;
  if (refresh) refresh.disabled = state.observationBusy || refresh.hidden;
  if (abandon) abandon.disabled = state.observationBusy || abandon.hidden;
  renderFieldObservationPendingDiagnostics();
  renderRecentDecisions();
}

function fieldObservationEntryDescription(entry) {
  const payload = entry.pending.payload;
  const execution = payload.execution_id ? `session ${payload.execution_id}` : "sans session";
  return `Clé ${entry.key} · décision ${payload.decision_id} · ${execution} · UUID ${payload.observation_id} · statut ${entry.status || "pending"} · observé ${payload.observed_at_utc} · enregistré ${payload.recorded_at_utc}`;
}

function renderFieldObservationPendingDiagnostics() {
  const container = document.querySelector("#observation-pending-diagnostics");
  if (!container || typeof document.createElement !== "function") return;
  const lock = state.fieldObservationLock;
  const entries = ["multiple_pending", "corrupt_pending", "persistence_missing", "inconsistent_persistence", "migration_requires_web_locks", "migration_failed"].includes(lock?.status)
    ? lock.entries || [] : [];
  const corruptions = lock?.corruptions || [];
  container.replaceChildren();
  container.hidden = entries.length === 0 && corruptions.length === 0;
  for (const entry of entries) {
    const item = document.createElement("article");
    item.className = "observation-pending-entry";
    const description = document.createElement("p");
    description.textContent = fieldObservationEntryDescription(entry);
    const actions = document.createElement("div");
    actions.className = "observation-entry-actions";
    const reconcile = document.createElement("button");
    reconcile.type = "button";
    reconcile.className = "secondary-button";
    reconcile.textContent = "Réconcilier";
    reconcile.disabled = state.observationBusy;
    reconcile.addEventListener("click", () => reconcileFieldObservationEntry(fieldObservationEntryId(entry)));
    const abandon = document.createElement("button");
    abandon.type = "button";
    abandon.className = "secondary-button";
    abandon.textContent = "Abandonner";
    abandon.disabled = state.observationBusy;
    abandon.addEventListener("click", () => abandonFieldObservationEntry(fieldObservationEntryId(entry)));
    actions.append(reconcile, abandon);
    item.append(description, actions);
    container.append(item);
  }
  for (const corruption of corruptions) {
    const item = document.createElement("article");
    item.className = "observation-pending-entry";
    const description = document.createElement("p");
    description.textContent = `Clé locale illisible ${corruption.key} · raison ${corruption.reason}`;
    const actions = document.createElement("div");
    actions.className = "observation-entry-actions";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary-button";
    remove.textContent = "Supprimer cette clé corrompue";
    remove.disabled = state.observationBusy;
    remove.addEventListener("click", () => removeCorruptFieldObservationEntry(fieldObservationEntryId(corruption)));
    actions.append(remove);
    item.append(description, actions);
    container.append(item);
  }
}

function fieldObservationConflictMessage() {
  return "Conflit d’observation : le relevé précédent doit être résolu avant tout nouvel envoi. Le brouillon et son identifiant d’origine sont conservés ; utilisez « Réconcilier l’observation précédente ».";
}

// Clicking the session's own observation action is an explicit choice of context.
// Do not infer this association for the general decision-screen action.
async function openSessionFieldObservation() {
  if (state.sessionBusy || state.sessionWriteUncertain || state.observationBusy) return;
  const session = currentSession();
  const missionId = state.acceptedMission?.mission_id;
  if (session && session.mission_id !== missionId) {
    sessionMessage("La session affichée ne correspond plus à cette mission. Rouvrez la mission avant de noter les conditions.", {error: true});
    return;
  }
  if (session && !["not_started", "in_progress", "completed", "interrupted"].includes(session.execution.status)) {
    sessionMessage("Vérifiez l’état de cette session avant de lui associer un relevé.", {error: true});
    return;
  }
  const mission = state.acceptedMission;
  if (mission?.source === "persisted" && !acceptedMissionMatchesSite()) {
    const configuration = state.configuration;
    const generation = state.configurationGeneration;
    const siteGeneration = state.decisionSiteGeneration;
    const revision = state.viewRevision;
    const fingerprint = decisionSiteFingerprint();
    const request = (state.observationSiteCheckSequence || 0) + 1;
    state.observationSiteCheckSequence = request;
    delete mission.observationSiteProof;
    const stillCurrent = () => state.observationSiteCheckSequence === request
      && state.acceptedMission === mission && currentSession() === session
      && ui.mission.open && !state.sessionBusy && !state.observationBusy
      && state.configuration === configuration && state.configurationGeneration === generation
      && state.decisionSiteGeneration === siteGeneration && state.viewRevision === revision
      && !state.decisionSiteReloadRequired && decisionSiteFingerprint() === fingerprint;
    try {
      sessionMessage("Vérification du site enregistré pour cette session…");
      const canonical = await fieldObservationNetworkRequest(
        `/v1/decisions/${encodeURIComponent(mission.decision_id)}/context`, {},
        async response => response.ok ? response.json() : null);
      if (!stillCurrent()) return;
      const location = canonical?.requested_site;
      if (!fingerprint || canonical?.decision_id !== mission.decision_id
          || !Number.isFinite(location?.latitude) || !Number.isFinite(location?.longitude)
          || location.latitude !== configuration.site.latitude
          || location.longitude !== configuration.site.longitude
          || mission.mission?.site_timezone !== siteTimezone()) {
        sessionMessage("Le site enregistré de cette mission ne correspond pas au site actuel, ou ne peut pas être vérifié. Aucun relevé n’a été créé.", {error: true});
        return;
      }
      mission.observationSiteProof = {fingerprint, siteGeneration, configurationGeneration: generation};
    } catch (_) {
      if (stillCurrent()) sessionMessage("Impossible de vérifier le site enregistré. Réessayez ; aucun relevé n’a été créé.", {error: true});
      return;
    }
  }
  state.fieldObservationSelectedExecutionId = session?.execution.execution_id || null;
  openFieldObservation("mission");
}

function openFieldObservation(source) {
  const context = observationContext(source);
  if (!context || (!context.decision_id && source !== "catalogue")) {
    showAvailabilityError("La décision courante n’est plus valide pour ce site. Préparez à nouveau votre nuit ou choisissez explicitement une décision récente.");
    setView("availability");
    return;
  }
  if (ui.observation.dataset) delete ui.observation.dataset.readOnly;
  const observationTitle = document.querySelector("#observation-title");
  if (observationTitle) observationTitle.textContent = "Observation terrain";
  resetFieldObservationForm();
  state.fieldObservationAnchorContext = Object.freeze({...context});
  state.fieldObservationDraftContext = Object.freeze(context);
  state.recentDecisions = {open: false, items: [], cursor: null, extension: 1};
  invalidateRecentDecisions();
  state.fieldObservationDecisionConfirmedAt = null;
  state.fieldObservationDecisionConfirmationRequired = false;
  state.fieldObservationContextInvalid = false;
  renderObservationLinkage();
  text("#observation-timezone", context.timezone
    ? `Fuseau du site : ${context.timezone}` : "Fuseau du site indisponible");
  const observedAt = document.querySelector("#observation-observed-at");
  let openingError = null;
  try {
    if (!context.timezone) throw new Error("timezone_unavailable");
    observedAt.value = formatDateTimeLocalInZone(new Date(), context.timezone);
  } catch (error) {
    observedAt.value = "";
    openingError = error?.message === "unsupported_site_timezone"
      ? "Le fuseau du site configuré n’est pas reconnu. Corrigez la configuration du site avant d’enregistrer une observation."
      : "La conversion du fuseau du site est indisponible sur cet appareil. Utilisez un navigateur compatible avant d’enregistrer une observation.";
    state.fieldObservationContextInvalid = true;
  }
  observationMessage("Choisissez les catégories observées, indiquez le vent mesuré en km/h ou précisez l’état de la surface.");
  state.fieldObservationInitialObservedAt = observedAt.value;
  renderObservationLinkage();
  // Restore the exact historical envelope, never migrate its UUID or payload.
  const pendingContext = state.fieldObservationLock?.context;
  if (source !== "catalogue" && pendingContext?.decision_id && pendingContext.decision_id !== context.decision_id && !context.execution_id && !pendingContext.execution_id
      && pendingContext.site_identity === context.site_identity && pendingContext.timezone === context.timezone) {
    state.fieldObservationDraftContext = Object.freeze({...pendingContext, historical: true});
  }
  const stopWrap = document.querySelector("#observation-stop-wrap");
  const quickStop = Boolean(context.execution_id && ["completed", "interrupted"].includes(currentSession()?.execution?.status));
  const stopParent = document.querySelector(quickStop ? "#observation-quick-stop" : ".observation-advanced-grid");
  if (stopWrap && stopParent?.append) stopParent.append(stopWrap);
  const contextEditor = document.querySelector(".observation-context-editor");
  if (contextEditor) contextEditor.open = source === "catalogue" || Boolean(state.fieldObservationLock);
  ui.observation.showModal();
  renderRecentDecisions();
  renderObservationLinkage();
  if (context.decision_id) loadSavedFieldObservations(state.fieldObservationDraftContext);
  if (source === "catalogue") openRecentDecisions();
  if (!webLocksAvailable()) {
    updateFieldObservationSubmitState();
    observationMessage("Publication indisponible sur ce navigateur : cette fonction exige Web Locks. La consultation et la réconciliation en lecture seule restent possibles.", {error: true});
    return;
  }
  if (openingError) {
    updateFieldObservationSubmitState();
    observationMessage(state.fieldObservationLock
      ? `${openingError} ${fieldObservationLockMessage(state.fieldObservationLock)}` : openingError, { error: true });
    return;
  }
  syncFieldObservationContext();
  restorePendingFieldObservation();
  updateFieldObservationSubmitState();
  if (state.fieldObservationLock) {
    observationMessage(fieldObservationLockMessage(state.fieldObservationLock), { error: true });
  }
}

function observationMessage(message, { error = false, success = false } = {}) {
  const element = document.querySelector("#observation-status");
  element.textContent = message;
  element.classList.toggle("observation-error", error);
  element.classList.toggle("confirmation-success", success && !error);
  if (success && !error) element.scrollIntoView?.({block: "nearest"});
}

function optionalObservationNumber(selector) {
  const raw = document.querySelector(selector).value.trim();
  return raw === "" ? null : Number(raw);
}

function selectedObservationChoice(name) {
  const value = document.querySelector(`[data-observation-choice="${name}"]`).value;
  return OBSERVATION_CHOICES[name].includes(value) ? value : null;
}

function sameFieldObservationContext(left, right) {
  return left?.decision_id === right?.decision_id
    && (left?.execution_id || null) === (right?.execution_id || null)
    && left?.timezone === right?.timezone
    && left?.site_identity === right?.site_identity;
}

function localDateTimeParts(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value || "");
  if (!match) throw new Error("invalid_local_datetime");
  const parts = match.slice(1).map(Number);
  const [year, month, day, hour, minute] = parts;
  const check = new Date(0);
  check.setUTCHours(hour, minute, 0, 0);
  check.setUTCFullYear(year, month - 1, day);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1
      || check.getUTCDate() !== day || check.getUTCHours() !== hour
      || check.getUTCMinutes() !== minute) throw new Error("invalid_local_datetime");
  return {year, month, day, hour, minute};
}

function zonedDateTimeParts(date, timezone) {
  if (typeof Intl === "undefined" || typeof Intl.DateTimeFormat !== "function") {
    throw new Error("timezone_unavailable");
  }
  let formatter;
  try {
    formatter = new NightMeritTime.DateTimeFormat("en-CA", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    });
  } catch (_error) {
    throw new Error("unsupported_site_timezone");
  }
  let values;
  try {
    if (typeof formatter?.formatToParts !== "function") throw new Error("format_to_parts_unavailable");
    values = Object.fromEntries(formatter.formatToParts(date)
      .filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
  } catch (_error) {
    throw new Error("timezone_unavailable");
  }
  const componentRanges = {
    year: [1, 9999], month: [1, 12], day: [1, 31],
    hour: [0, 23], minute: [0, 59], second: [0, 59],
  };
  if (Object.entries(componentRanges).some(([name, [minimum, maximum]]) => (
    !Number.isFinite(values[name]) || !Number.isInteger(values[name])
      || values[name] < minimum || values[name] > maximum
  ))) throw new Error("timezone_unavailable");
  return {year: values.year, month: values.month, day: values.day,
    hour: values.hour, minute: values.minute, second: values.second};
}

function formatDateTimeLocalInZone(date, timezone) {
  const parts = zonedDateTimeParts(date, timezone);
  const pad = (value) => String(value).padStart(2, "0");
  return `${String(parts.year).padStart(4, "0")}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

function utcMilliseconds(year, month, day, hour = 0, minute = 0, second = 0, millisecond = 0) {
  const date = new Date(0);
  date.setUTCHours(hour, minute, second, millisecond);
  date.setUTCFullYear(year, month - 1, day);
  return date.getTime();
}

function localDateTimeToUtc(value, timezone) {
  if (!timezone) throw new Error("timezone_unavailable");
  const wanted = localDateTimeParts(value);
  const wallClockAsUtc = utcMilliseconds(
    wanted.year, wanted.month, wanted.day, wanted.hour, wanted.minute,
  );
  const minimumSupportedInstant = utcMilliseconds(1, 1, 1);
  const maximumSupportedInstant = utcMilliseconds(9999, 12, 31, 23, 59, 59);
  const offsets = new Set();
  const sampledInstants = new Set();
  for (let hours = -48; hours <= 48; hours += 6) {
    const instant = Math.max(minimumSupportedInstant, Math.min(
      maximumSupportedInstant, wallClockAsUtc + hours * 3600000,
    ));
    if (sampledInstants.has(instant)) continue;
    sampledInstants.add(instant);
    const parts = zonedDateTimeParts(new Date(instant), timezone);
    offsets.add(utcMilliseconds(
      parts.year, parts.month, parts.day, parts.hour, parts.minute, parts.second,
    ) - instant);
  }
  const matches = [];
  for (const offset of offsets) {
    const instant = wallClockAsUtc - offset;
    const parts = zonedDateTimeParts(new Date(instant), timezone);
    if (parts.year === wanted.year && parts.month === wanted.month && parts.day === wanted.day
        && parts.hour === wanted.hour && parts.minute === wanted.minute) matches.push(instant);
  }
  const unique = [...new Set(matches)].sort((left, right) => left - right);
  if (!unique.length) throw new Error("nonexistent_local_datetime");
  if (unique.length > 1) throw new Error("ambiguous_local_datetime");
  return new Date(unique[0]).toISOString();
}

function fieldObservationDraftForContext(context) {
  if (!context?.decision_id) return null;
  const surface = document.querySelector('input[name="observation-surface"]:checked')?.value || null;
  const moonHalo = document.querySelector("#observation-moon-halo").value;
  const hfr = optionalObservationNumber("#observation-hfr");
  const conditions = {
    temperature_c: optionalObservationNumber("#observation-temperature"),
    relative_humidity_percent: optionalObservationNumber("#observation-humidity"),
    cloud_state: selectedObservationChoice("clouds"),
    transparency: selectedObservationChoice("transparency"),
    seeing: document.querySelector("#observation-seeing").value || null,
    wind_speed_kmh: optionalObservationNumber("#observation-wind"),
    surface_condition: surface,
    moon_halo: moonHalo === "" ? null : moonHalo === "true",
  };
  const windStrength = document.querySelector("#observation-wind-strength")?.value || null;
  const windImpact = document.querySelector("#observation-wind-impact")?.value || null;
  if (windStrength !== null || windImpact !== null) {
    conditions.wind_strength = windStrength;
    conditions.wind_impact = windImpact;
  }
  const acquisition = {
    attempted_frames: optionalObservationNumber("#observation-attempted-frames"),
    usable_frames: optionalObservationNumber("#observation-usable-frames"),
    stop_reason: document.querySelector("#observation-stop-reason").value || null,
  };
  const technical = {
    hfr,
    hfr_unit: hfr === null ? null : document.querySelector("#observation-hfr-unit").value,
    sky_background: null,
    sky_background_unit: null,
    guiding_rms_arcsec: optionalObservationNumber("#observation-guiding"),
  };
  const hasFact = [...Object.values(conditions), ...Object.values(acquisition), ...Object.values(technical)]
    .some((value) => value !== null);
  if (!hasFact) return null;
  return {
    decision_id: context.decision_id, execution_id: context.execution_id || null,
    observed_at_local: document.querySelector("#observation-observed-at").value,
    timezone: context.timezone,
    conditions, acquisition, technical,
  };
}

function fieldObservationDraft() {
  const draftContext = state.fieldObservationDraftContext;
  if (!draftContext || state.fieldObservationContextInvalid) return null;
  return fieldObservationDraftForContext(draftContext);
}

function buildFieldObservationPayload(draft = fieldObservationDraft(), recordedAt = new Date().toISOString(), observationId = null) {
  if (!draft) return null;
  const observedAt = localDateTimeToUtc(draft.observed_at_local, draft.timezone);
  if (Date.parse(observedAt) > Date.parse(recordedAt)) throw new Error("observed_at_in_future");
  return {
    observation_id: observationId || crypto.randomUUID(), decision_id: draft.decision_id,
    execution_id: draft.execution_id,
    observed_at_utc: observedAt, recorded_at_utc: recordedAt,
    supersedes_observation_id: null,
    conditions: draft.conditions, acquisition: draft.acquisition, technical: draft.technical,
    confidence: "medium",
    quality_flags: ["estimated", "partial"],
  };
}

function fieldObservationSnapshot(draft = fieldObservationDraft()) {
  return draft ? JSON.stringify(draft) : null;
}

function snapshotFromObservationPayload(payload, observedAtLocal, timezone) {
  if (!payload) return null;
  return JSON.stringify({
    decision_id: payload.decision_id, execution_id: payload.execution_id || null,
    observed_at_local: observedAtLocal, timezone,
    conditions: payload.conditions, acquisition: payload.acquisition, technical: payload.technical,
  });
}

function legacySnapshotFromObservationPayload(payload) {
  if (!payload) return null;
  return JSON.stringify({
    decision_id: payload.decision_id, execution_id: payload.execution_id || null,
    conditions: payload.conditions, acquisition: payload.acquisition, technical: payload.technical,
  });
}

function pendingObservationKey(decisionId, executionId) {
  const decision = `decision:${encodeURIComponent(decisionId)}`;
  const scope = executionId === null || executionId === undefined
    ? "decision-only"
    : `execution:${encodeURIComponent(executionId)}`;
  return `astropilot.pendingFieldObservation.${decision}.${scope}`;
}

function plainObservationRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function exactObservationKeys(value, expected) {
  return plainObservationRecord(value)
    && Object.keys(value).sort().join("\u0000") === [...expected].sort().join("\u0000");
}

function validObservationIdentity(value) {
  return typeof value === "string" && OBSERVATION_IDENTITY_PATTERN.test(value);
}

function validOptionalObservationNumber(value, { minimum = null, maximum = null, integer = false } = {}) {
  if (value === null) return true;
  return typeof value === "number" && Number.isFinite(value)
    && (!integer || Number.isInteger(value))
    && (minimum === null || value >= minimum)
    && (maximum === null || value <= maximum);
}

function validOptionalObservationChoice(value, choices) {
  return value === null || (typeof value === "string" && choices.includes(value));
}

function validObservationTimestamp(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value;
}

function validPendingFieldObservationPayload(payload, expectedContext) {
  if (!exactObservationKeys(payload, [
    "observation_id", "decision_id", "execution_id", "observed_at_utc", "recorded_at_utc",
    "supersedes_observation_id", "conditions", "acquisition", "technical", "confidence", "quality_flags",
  ])) return false;
  if (!validObservationIdentity(payload.observation_id) || !validObservationIdentity(payload.decision_id)) return false;
  if (payload.execution_id !== null && !validObservationIdentity(payload.execution_id)) return false;
  if (payload.decision_id !== expectedContext.decision_id
    || payload.execution_id !== (expectedContext.execution_id || null)) return false;
  if (!validObservationTimestamp(payload.observed_at_utc) || !validObservationTimestamp(payload.recorded_at_utc)) return false;
  if (Date.parse(payload.recorded_at_utc) < Date.parse(payload.observed_at_utc)) return false;
  if (payload.supersedes_observation_id !== null || payload.confidence !== "medium") return false;
  if (!Array.isArray(payload.quality_flags)
    || payload.quality_flags.length !== 2
    || payload.quality_flags[0] !== "estimated"
    || payload.quality_flags[1] !== "partial") return false;

  const conditions = payload.conditions;
  const conditionKeys = ["temperature_c", "relative_humidity_percent", "cloud_state", "transparency", "seeing",
    "wind_speed_kmh", "surface_condition", "moon_halo"];
  if (!exactObservationKeys(conditions, conditionKeys)
      && !exactObservationKeys(conditions, [...conditionKeys, "wind_strength", "wind_impact"])) return false;
  if (!validOptionalObservationChoice(conditions.wind_strength ?? null, Object.keys(OBSERVATION_WIND_STRENGTH))
      || !validOptionalObservationChoice(conditions.wind_impact ?? null, Object.keys(OBSERVATION_WIND_IMPACT))) return false;
  if (!validOptionalObservationNumber(conditions.temperature_c)
    || !validOptionalObservationNumber(conditions.relative_humidity_percent, {minimum: 0, maximum: 100})
    || !validOptionalObservationChoice(conditions.cloud_state, OBSERVATION_CHOICES.clouds)
    || !validOptionalObservationChoice(conditions.transparency, OBSERVATION_CHOICES.transparency)
    || !validOptionalObservationChoice(conditions.seeing, OBSERVATION_SEEING_CHOICES)
    || !validOptionalObservationNumber(conditions.wind_speed_kmh, {minimum: 0})
    || !validOptionalObservationChoice(conditions.surface_condition, Object.keys(OBSERVATION_SURFACE_INPUTS))
    || (conditions.moon_halo !== null && typeof conditions.moon_halo !== "boolean")) return false;

  const acquisition = payload.acquisition;
  if (!exactObservationKeys(acquisition, ["attempted_frames", "usable_frames", "stop_reason"])) return false;
  if (!validOptionalObservationNumber(acquisition.attempted_frames, {minimum: 0, integer: true})
    || !validOptionalObservationNumber(acquisition.usable_frames, {minimum: 0, integer: true})
    || !validOptionalObservationChoice(acquisition.stop_reason, OBSERVATION_STOP_REASONS)
    || (acquisition.usable_frames !== null && acquisition.attempted_frames === null)
    || (acquisition.usable_frames !== null && acquisition.usable_frames > acquisition.attempted_frames)) return false;

  const technical = payload.technical;
  if (!exactObservationKeys(technical, ["hfr", "hfr_unit", "sky_background", "sky_background_unit", "guiding_rms_arcsec"])) return false;
  if (!validOptionalObservationNumber(technical.hfr, {minimum: 0})
    || !validOptionalObservationChoice(technical.hfr_unit, ["px", "arcsec"])
    || (technical.hfr === null) !== (technical.hfr_unit === null)
    || technical.sky_background !== null
    || technical.sky_background_unit !== null
    || !validOptionalObservationNumber(technical.guiding_rms_arcsec, {minimum: 0})) return false;

  const hasFact = [...Object.values(conditions), ...Object.values(acquisition), technical.hfr, technical.guiding_rms_arcsec]
    .some((item) => item !== null);
  return hasFact;
}

function validPendingFieldObservation(value, expectedContext) {
  if (!(exactObservationKeys(value, ["version", "payload", "snapshot", "observed_at_local", "timezone"])
      || (exactObservationKeys(value, ["version", "payload", "snapshot", "observed_at_local", "timezone", "recovery_sequence"])
        && Number.isSafeInteger(value.recovery_sequence) && value.recovery_sequence > 0))
      || value.version !== PENDING_FIELD_OBSERVATION_VERSION
      || typeof value.snapshot !== "string"
      || typeof value.observed_at_local !== "string"
      || value.timezone !== expectedContext.timezone
      || !validPendingFieldObservationPayload(value.payload, expectedContext)) return false;
  let normalized;
  try {
    normalized = localDateTimeToUtc(value.observed_at_local, value.timezone);
  } catch (_error) {
    return false;
  }
  return normalized === value.payload.observed_at_utc
    && value.snapshot === snapshotFromObservationPayload(
      value.payload, value.observed_at_local, value.timezone,
    );
}

function migratedLegacyPendingFieldObservation(value, expectedContext) {
  if (!exactObservationKeys(value, ["payload", "snapshot"])
      || typeof value.snapshot !== "string"
      || !expectedContext?.timezone
      || !validPendingFieldObservationPayload(value.payload, expectedContext)
      || value.snapshot !== legacySnapshotFromObservationPayload(value.payload)) return null;
  const observedAtLocal = formatDateTimeLocalInZone(
    new Date(value.payload.observed_at_utc), expectedContext.timezone,
  );
  return {
    version: PENDING_FIELD_OBSERVATION_VERSION,
    payload: value.payload,
    snapshot: snapshotFromObservationPayload(value.payload, observedAtLocal, expectedContext.timezone),
    observed_at_local: observedAtLocal,
    timezone: expectedContext.timezone,
  };
}

function validFieldObservationLock(value) {
  const validEntry = (entry) => (exactObservationKeys(entry, ["key", "pending", "context"])
      || exactObservationKeys(entry, ["key", "pending", "context", "status"]))
    && typeof entry.key === "string"
    && (!entry.status || ["pending", "conflict", "invalid"].includes(entry.status))
    && entry.key === fieldObservationContextKey(entry.context)
    && validPendingFieldObservation(entry.pending, entry.context);
  const validCorruption = (entry) => exactObservationKeys(entry, ["key", "reason", "raw"])
    && typeof entry.key === "string"
    && entry.key.startsWith(FIELD_OBSERVATION_PENDING_PREFIX)
    && typeof entry.reason === "string"
    && (entry.raw === null || typeof entry.raw === "string");
  if ((exactObservationKeys(value, ["version", "generation", "status", "entries"])
      || exactObservationKeys(value, ["version", "generation", "status", "entries", "corruptions"]))
      && value.version === FIELD_OBSERVATION_LOCK_VERSION
      && value.status === "multiple_pending"
      && validObservationIdentity(value.generation)
     && Array.isArray(value.entries)
      && value.entries.length > 1) {
    return value.entries.every(validEntry)
      && (!value.corruptions || value.corruptions.every(validCorruption));
  }
  if (exactObservationKeys(value, ["version", "generation", "status", "entries", "corruptions"])
      && value.version === FIELD_OBSERVATION_LOCK_VERSION
      && value.status === "corrupt_pending"
      && validObservationIdentity(value.generation)
      && Array.isArray(value.entries)
      && value.entries.length <= 1
      && Array.isArray(value.corruptions)
      && value.corruptions.length > 0) {
    return value.entries.every(validEntry) && value.corruptions.every(validCorruption);
  }
  if (!exactObservationKeys(value, ["version", "generation", "status", "key", "pending", "context"])
      || value.version !== FIELD_OBSERVATION_LOCK_VERSION
      || !["pending", "conflict", "invalid"].includes(value.status)
      || !validObservationIdentity(value.generation)
      || typeof value.key !== "string"
      || !plainObservationRecord(value.context)
      || typeof value.context.site_identity !== "string"
      || value.key !== fieldObservationContextKey(value.context)
      || !validPendingFieldObservation(value.pending, value.context)) return false;
  return true;
}

function storedFieldObservationLockValue(lock) {
  if (["multiple_pending", "corrupt_pending"].includes(lock.status)) {
    return {
      version: FIELD_OBSERVATION_LOCK_VERSION,
      generation: lock.generation,
      status: lock.status,
      entries: lock.entries.map(({key, pending, context, status}) => ({key, pending, context, ...(status ? {status} : {})})),
      ...(lock.corruptions ? {corruptions: lock.corruptions.map(({key, reason, raw}) => ({key, reason, raw}))} : {}),
    };
  }
  return {
    version: FIELD_OBSERVATION_LOCK_VERSION,
    generation: lock.generation,
    status: lock.status,
    key: lock.key,
    pending: lock.pending,
    context: lock.context,
  };
}

function fieldObservationLockGeneration(pending) {
  return `lock-${pending.payload.observation_id}`;
}

function sameFieldObservationLock(left, right) {
  return Boolean(left && right
    && left.generation === right.generation
    && (left.key || null) === (right.key || null)
    && left.pending?.payload?.observation_id === right.pending?.payload?.observation_id);
}

function adoptFieldObservationLock(lock) {
  invalidateRecentDecisions();
  state.fieldObservationLock = lock ? Object.freeze(lock) : null;
  state.fieldObservationConflict = lock?.status === "conflict"
    ? Object.freeze({key: lock.key, pending: lock.pending}) : null;
}

function parseStoredFieldObservationLock(raw) {
  const parsed = JSON.parse(raw);
  if (parsed?.version === 1 && exactObservationKeys(parsed, ["version", "status", "key", "pending", "context"])) {
    const migratedPending = migratedLegacyPendingFieldObservation(parsed.pending, parsed.context);
    if (migratedPending) parsed.pending = migratedPending;
    parsed.version = FIELD_OBSERVATION_LOCK_VERSION;
    parsed.generation = fieldObservationLockGeneration(parsed.pending);
  }
  if (!validFieldObservationLock(parsed)) throw new Error("invalid_field_observation_lock");
  return parsed;
}

function adoptStoredFieldObservationLockOrBlock(raw) {
  try {
    if (raw === null) throw new Error("missing_field_observation_lock");
    adoptFieldObservationLock(parseStoredFieldObservationLock(raw));
  } catch (_error) {
    adoptFieldObservationLock({status: "unreadable", persistence_missing: true});
  }
}

function persistedFieldObservationLock() {
  try {
    const raw = localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY);
    return raw === null ? {available: true, raw: null, lock: null}
      : {available: true, raw, lock: parseStoredFieldObservationLock(raw),
        migration: JSON.parse(raw)?.version === 1};
  } catch (error) {
    let raw = null;
    try { raw = localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY); } catch (_storageError) {}
    return {available: false, raw, lock: null, reason: error?.message || "storage"};
  }
}

function webLocksAvailable() {
  return typeof navigator !== "undefined" && typeof navigator.locks?.request === "function";
}

// Separate origin storage: localStorage.clear() cannot erase this recovery journal.
// Every read/write and publication is serialized by the same mandatory Web Lock.
const FIELD_OBSERVATION_RECOVERY_DB = "fieldObservationRecovery";
let fieldObservationRecoveryJournal = null;
let fieldObservationRecoveryResolved = new Set();
let fieldObservationRecoveryRetired = new Set();
const FIELD_OBSERVATION_CONFIRMED_RECOVERY_PENDING = "Observation confirmée côté serveur. Le nettoyage local durable doit être réconcilié ; l’UUID d’origine reste conservé dans la recovery pending.";

function recoveryFieldObservationArtifacts() {
  const artifacts = fieldObservationArtifacts(state.fieldObservationLock);
  return [...artifacts.entries, ...artifacts.corruptions];
}

function validFieldObservationRecoveryJournal(value) {
  return (exactObservationKeys(value, ["version", "entries", "resolved"]) && value.version === 1
      || exactObservationKeys(value, ["version", "entries", "resolved", "epoch", "resolved_watermark"])
        && value.version === 2 && Number.isSafeInteger(value.epoch) && value.epoch >= 0
        && Number.isSafeInteger(value.resolved_watermark) && value.resolved_watermark >= 0
        && value.resolved_watermark <= value.epoch)
     && Array.isArray(value.entries) && Array.isArray(value.resolved)
    && value.resolved.every(id => value.version === 1 ? typeof id === "string"
      : exactObservationKeys(id, ["digest", "sequence"]) && typeof id.digest === "string"
        && /^[a-f0-9]{64}$/.test(id.digest)
        && Number.isSafeInteger(id.sequence) && id.sequence >= 0 && id.sequence <= value.epoch)
    && new Set(value.entries.map(item => item?.entry_id)).size === value.entries.length
    && value.entries.every(item => {
      if (!plainObservationRecord(item) || typeof item.entry_id !== "string"
          || item.entry_id !== fieldObservationEntryId(item)
          || !["pending_storage", "global_lock"].includes(item.origin)
          || typeof item.key !== "string" || typeof item.created_at !== "string"
          || typeof item.updated_at !== "string"
          || !Number.isFinite(Date.parse(item.created_at)) || !Number.isFinite(Date.parse(item.updated_at))) return false;
      if (item.pending) return (value.version === 1 || item.pending.recovery_sequence === undefined
          || item.pending.recovery_sequence > value.resolved_watermark && item.pending.recovery_sequence <= value.epoch)
        && item.key === fieldObservationContextKey(item.context)
        && validPendingFieldObservation(item.pending, item.context)
        && typeof item.generation === "string";
      return typeof item.raw === "string" && typeof item.reason === "string"
        && (item.key.startsWith(FIELD_OBSERVATION_PENDING_PREFIX)
          || (item.origin === "global_lock" && item.key === FIELD_OBSERVATION_LOCK_KEY));
    });
}

async function fieldObservationRecoveryDigest(id) {
  try {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
    return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
  } catch (error) { throw fieldObservationRecoveryError("recovery_unavailable", error); }
}

function fieldObservationRecoveryError(code, cause) {
  if (cause?.message?.startsWith("recovery_")) return cause;
  return new Error(code, {cause});
}

function fieldObservationRecoveryTransaction(value = undefined) {
  return new Promise((resolve, reject) => {
    let db = null;
    let transaction = null;
    let settled = false;
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error && transaction) { try { transaction.abort(); } catch (_error) {} }
      if (db) db.close();
      if (error) reject(error); else resolve(result);
    };
    const timer = setTimeout(() => finish(new Error("recovery_timeout")), 15000);
    try {
      if (typeof indexedDB === "undefined") throw new Error("recovery_unavailable");
      const request = indexedDB.open(FIELD_OBSERVATION_RECOVERY_DB + (globalThis.NightMeritStorageNamespace || ""), 1);
      request.onblocked = () => finish(fieldObservationRecoveryError("recovery_unavailable", new Error("indexeddb_upgrade_blocked")));
      request.onerror = () => finish(fieldObservationRecoveryError("recovery_unavailable", request.error));
      request.onupgradeneeded = () => {
        try { request.result.createObjectStore("journal"); }
        catch (error) { finish(fieldObservationRecoveryError("recovery_schema", error)); }
      };
      request.onsuccess = () => {
        db = request.result;
        if (settled) { db.close(); return; }
        try {
          transaction = db.transaction("journal", value === undefined ? "readonly" : "readwrite");
          const store = transaction.objectStore("journal");
          const operation = value === undefined ? store.get("inventory") : store.put(value, "inventory");
          operation.onerror = () => finish(fieldObservationRecoveryError("recovery_transaction", operation.error));
          let result;
          operation.onsuccess = () => { result = operation.result; };
          transaction.oncomplete = () => finish(null, result);
          transaction.onerror = transaction.onabort = () => finish(fieldObservationRecoveryError("recovery_transaction", transaction.error));
        } catch (error) { finish(fieldObservationRecoveryError(
          error?.name === "NotFoundError" ? "recovery_schema" : "recovery_transaction", error)); }
      };
    } catch (error) { finish(fieldObservationRecoveryError("recovery_unavailable", error)); }
  });
}

function markResolvedFieldObservationRecovery(entry, equivalent = false) {
  for (const candidate of [...recoveryFieldObservationArtifacts(), ...(fieldObservationRecoveryJournal?.entries || []), entry]) {
    if (fieldObservationEntryId(candidate) === fieldObservationEntryId(entry)
        || (equivalent && sameFieldObservationArtifact(candidate, entry))) {
      fieldObservationRecoveryResolved.add(fieldObservationEntryId(candidate));
    }
  }
}

async function loadFieldObservationRecoveryUnlocked() {
  const journal = await fieldObservationRecoveryTransaction();
  if (journal !== undefined && !validFieldObservationRecoveryJournal(journal)) throw new Error("recovery_corrupt");
  // Version 1 identities remain as migration tombstones. Version 2 publications
  // carry a sequence in the envelope, so a watermark replaces their tombstones.
  fieldObservationRecoveryJournal = journal?.version === 2 ? journal
    : {...(journal || {entries: [], resolved: []}), version: 2, epoch: 0, resolved_watermark: 0,
      resolved: await Promise.all((journal?.resolved || []).map(async id => ({digest: await fieldObservationRecoveryDigest(id), sequence: 0})))};
  fieldObservationRecoveryResolved = new Set();
  const memory = fieldObservationArtifacts(state.fieldObservationLock);
  const disk = fieldObservationArtifacts(persistedInventoryFieldObservationLock(pendingFieldObservationInventory()));
  const digests = new Map(await Promise.all([...memory.entries, ...memory.corruptions, ...disk.entries, ...disk.corruptions]
    .map(async entry => [fieldObservationEntryId(entry), await fieldObservationRecoveryDigest(fieldObservationEntryId(entry))])));
  const compacted = entry => entry.pending?.recovery_sequence !== undefined
    && entry.pending.recovery_sequence <= fieldObservationRecoveryJournal.resolved_watermark;
  const retired = entry => compacted(entry)
    || fieldObservationRecoveryJournal.resolved.some(item => item.digest === digests.get(fieldObservationEntryId(entry)));
  fieldObservationRecoveryRetired = new Set([...memory.entries, ...memory.corruptions, ...disk.entries, ...disk.corruptions]
    .filter(retired).map(fieldObservationEntryId));
  // Remove only exact retired disk artefacts, under the mandatory Web Lock.
  // A stale page cannot promote its old envelope to a new sequence.
  for (const entry of [...disk.entries, ...disk.corruptions]) {
    const raw = entry.pending ? JSON.stringify(entry.pending) : entry.raw;
    if (retired(entry) && localStorage.getItem(entry.key) === raw) localStorage.removeItem(entry.key);
  }
  const persisted = persistedFieldObservationLock();
  if (persisted.lock) {
    const items = fieldObservationArtifacts(persisted.lock);
    const remaining = {entries: items.entries.filter(keepEntry => !retired(keepEntry)),
      corruptions: items.corruptions.filter(keepEntry => !retired(keepEntry))};
    if (remaining.entries.length !== items.entries.length || remaining.corruptions.length !== items.corruptions.length) {
      if (localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY) !== persisted.raw) throw new Error("recovery_context_changed");
      if (!remaining.entries.length && !remaining.corruptions.length) localStorage.removeItem(FIELD_OBSERVATION_LOCK_KEY);
      else {
        const lock = remaining.entries.length === 1 && !remaining.corruptions.length
          ? {...remaining.entries[0], version: FIELD_OBSERVATION_LOCK_VERSION,
            generation: fieldObservationLockGeneration(remaining.entries[0].pending), status: remaining.entries[0].status || "pending"}
          : {...persisted.lock, ...remaining, status: remaining.entries.length > 1 ? "multiple_pending" : "corrupt_pending"};
        localStorage.setItem(FIELD_OBSERVATION_LOCK_KEY, JSON.stringify(storedFieldObservationLockValue(lock)));
      }
    }
  }
  const keep = entry => !retired(entry);
  const entries = memory.entries.filter(keep);
  const corruptions = memory.corruptions.filter(keep);
  for (const entry of fieldObservationRecoveryJournal.entries) {
    const list = entry.pending ? entries : corruptions;
    if (!list.some(candidate => sameFieldObservationArtifact(candidate, entry))) list.push(entry);
  }
  if (entries.length || corruptions.length) {
    const unchanged = entries.length === memory.entries.length && corruptions.length === memory.corruptions.length
      && entries.every((entry, index) => entry === memory.entries[index])
      && corruptions.every((entry, index) => entry === memory.corruptions[index]);
    if (!unchanged) adoptFieldObservationLock({status: "persistence_missing", entries, corruptions});
  } else if (memory.entries.length || memory.corruptions.length
      || state.fieldObservationLock?.recovery_error) adoptFieldObservationLock(null);
  adoptFieldObservationLock(inventoriedFieldObservationLock(pendingFieldObservationInventory()));
  await saveFieldObservationRecoveryUnlocked();
}

async function saveFieldObservationRecoveryUnlocked() {
  const now = new Date().toISOString();
  const entries = new Map(fieldObservationRecoveryJournal.entries.map(entry => [entry.entry_id, entry]));
  for (const entry of recoveryFieldObservationArtifacts()) {
    if (entry.pending?.recovery_sequence !== undefined
        && entry.pending.recovery_sequence <= fieldObservationRecoveryJournal.resolved_watermark) continue;
    const entry_id = fieldObservationEntryId(entry);
    if (fieldObservationRecoveryRetired.has(entry_id)) continue;
    entries.set(entry_id, {...entry, origin: entry.origin || "pending_storage",
      generation: entry.generation || (entry.pending ? fieldObservationLockGeneration(entry.pending) : null),
      entry_id, created_at: entries.get(entry_id)?.created_at || now, updated_at: now});
  }
  for (const id of fieldObservationRecoveryResolved) entries.delete(id);
  const epoch = Math.max(fieldObservationRecoveryJournal.epoch,
    ...[...entries.values()].map(entry => entry.pending?.recovery_sequence || 0));
  const sequences = [...entries.values()].map(entry => entry.pending?.recovery_sequence).filter(Number.isSafeInteger);
  const resolved_watermark = Math.max(fieldObservationRecoveryJournal.resolved_watermark,
    sequences.length ? Math.min(...sequences) - 1 : epoch);
  // Retain only unsequenced migration identities, or resolutions above a live gap.
  const resolvedByDigest = new Map(fieldObservationRecoveryJournal.resolved.map(item => [item.digest, item]));
  for (const id of fieldObservationRecoveryResolved) {
    const entry = [...fieldObservationRecoveryJournal.entries, ...recoveryFieldObservationArtifacts()]
      .find(entry => fieldObservationEntryId(entry) === id);
    const digest = await fieldObservationRecoveryDigest(id);
    resolvedByDigest.set(digest, {digest, sequence: entry?.pending?.recovery_sequence || 0});
  }
  const resolved = [...resolvedByDigest.values()].filter(item => item.sequence === 0 || item.sequence > resolved_watermark);
  const journal = {version: 2, entries: [...entries.values()], resolved, epoch, resolved_watermark};
  if (!validFieldObservationRecoveryJournal(journal)) throw new Error("recovery_invalid_write");
  if (JSON.stringify(journal).length > 512 * 1024) throw new Error("recovery_quota");
  await fieldObservationRecoveryTransaction(journal);
  fieldObservationRecoveryJournal = journal;
}

async function withFieldObservationWebLock(callback, operation = null) {
  if (!webLocksAvailable()) return {executed: false, reason: "web_locks_unavailable", value: false};
  let executed = false;
  try {
    const options = {mode: "exclusive"};
    if (operation?.abortController?.signal) options.signal = operation.abortController.signal;
    const value = await navigator.locks.request(
      FIELD_OBSERVATION_WEB_LOCK_NAME + (globalThis.NightMeritStorageNamespace || ""),
      options,
      async () => {
        await loadFieldObservationRecoveryUnlocked();
        if (operation?.abortController?.signal.aborted) throw staleFieldObservationOperationError();
        executed = true;
        try { return await callback(); }
        finally {
          await saveFieldObservationRecoveryUnlocked();
          if (operation?.results?.network_result === "confirmed") operation.results.recovery_cleanup_result = "complete";
        }
      },
    );
    return {executed, reason: executed ? null : "web_lock_denied", value,
      network_result: operation?.results?.network_result, recovery_cleanup_result: operation?.results?.recovery_cleanup_result};
  } catch (error) {
    if (error?.message?.startsWith("recovery_")) {
      adoptFieldObservationLock({...state.fieldObservationLock, status: "unreadable", recovery_error: error.message});
      state.fieldObservationInventoryReady = false;
      updateFieldObservationSubmitState();
      observationMessage(`Journal de récupération bloqué : ${error.message}. Toute publication reste bloquée.`, {error: true});
    }
    if (operation?.results?.network_result === "confirmed" && error?.message?.startsWith("recovery_")) {
      operation.results.recovery_cleanup_result = "pending";
      observationMessage(FIELD_OBSERVATION_CONFIRMED_RECOVERY_PENDING, {error: true});
    }
    return {executed, reason: error?.message?.startsWith("recovery_") ? error.message : "web_lock_failed", value: false, error,
      network_result: operation?.results?.network_result, recovery_cleanup_result: operation?.results?.recovery_cleanup_result};
  }
}

function writeFieldObservationLockUnlocked(lock, expectedLock = state.fieldObservationLock) {
  const stored = storedFieldObservationLockValue(lock);
  const expectedRaw = expectedLock ? JSON.stringify(storedFieldObservationLockValue(expectedLock)) : null;
  try {
    const currentRaw = localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY);
    if (currentRaw !== expectedRaw) {
      if (currentRaw !== null) adoptStoredFieldObservationLockOrBlock(currentRaw);
      else if (expectedLock) adoptFieldObservationLock({...expectedLock, persistence_missing: true});
      return false;
    }
    const storedRaw = JSON.stringify(stored);
    localStorage.setItem(FIELD_OBSERVATION_LOCK_KEY, storedRaw);
    if (localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY) !== storedRaw) return false;
    adoptFieldObservationLock(stored);
    return true;
  } catch (_error) {
    adoptFieldObservationLock({...lock, persistence_missing: true});
    return false;
  }
}

function restoreFieldObservationLock() {
  const persisted = persistedFieldObservationLock();
  if (!persisted.available) {
    adoptFieldObservationLock({status: "unreadable", persistence_missing: true});
    return false;
  }
  if (persisted.raw === null) return true;
  try {
    adoptFieldObservationLock(persisted.lock);
    return true;
  } catch (_error) {
    adoptFieldObservationLock({status: "unreadable", persistence_missing: true});
    return false;
  }
}

function clearFieldObservationLockUnlocked(lock = state.fieldObservationLock) {
  if (!lock) return true;
  if (["multiple_pending", "corrupt_pending", "persistence_missing"].includes(lock.status)) return false;
  let removed = true;
  const expectedRaw = JSON.stringify(storedFieldObservationLockValue(lock));
  try {
    const currentRaw = localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY);
    if (currentRaw !== expectedRaw) {
      if (currentRaw === null && lock.persistence_missing) {
        if (lock.key) {
          const pendingRaw = localStorage.getItem(lock.key);
          if (pendingRaw === JSON.stringify(lock.pending)) localStorage.removeItem(lock.key);
          else if (pendingRaw !== null) return false;
        }
        markResolvedFieldObservationRecovery(lock, true);
        if (sameFieldObservationLock(state.fieldObservationLock, lock)) {
          state.fieldObservationLock = null;
          state.fieldObservationConflict = null;
        }
        return true;
      }
      removed = false;
      if (currentRaw !== null) adoptFieldObservationLock(parseStoredFieldObservationLock(currentRaw));
      else adoptFieldObservationLock({...lock, persistence_missing: true});
      return false;
    }
    if (lock.key) {
      const expectedPending = JSON.stringify(lock.pending);
      if (localStorage.getItem(lock.key) === expectedPending) localStorage.removeItem(lock.key);
      else if (localStorage.getItem(lock.key) !== null) return false;
    }
    const confirmedRaw = localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY);
    if (confirmedRaw !== expectedRaw) {
      if (confirmedRaw !== null) adoptFieldObservationLock(parseStoredFieldObservationLock(confirmedRaw));
      else adoptFieldObservationLock({...lock, persistence_missing: true});
      return false;
    }
    localStorage.removeItem(FIELD_OBSERVATION_LOCK_KEY);
    if (localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY) !== null) return false;
  } catch (_error) {
    removed = false;
  }
  if (removed) markResolvedFieldObservationRecovery(lock, true);
  if (removed && sameFieldObservationLock(state.fieldObservationLock, lock)) {
    state.fieldObservationLock = null;
    state.fieldObservationConflict = null;
  }
  return removed;
}

function fieldObservationLockMessage(lock = state.fieldObservationLock) {
  if (!lock) return "";
  if (lock.recovery_error) return `Journal de récupération bloqué : ${lock.recovery_error}. Les données sont conservées et toute publication reste bloquée.`;
  if (lock.status === "multiple_pending") {
    return `${lock.entries.length} observations locales non résolues ont été détectées. Résolvez chaque entrée séparément ; aucun nouvel envoi n’est autorisé.`;
  }
  if (lock.status === "corrupt_pending") {
    return `${lock.corruptions.length} clé(s) locale(s) illisible(s) ont été détectée(s). Supprimez explicitement chaque clé ciblée avant tout nouvel envoi.`;
  }
  if (lock.status === "inconsistent_persistence") {
    return "Le verrou global et les observations locales divergent. Toutes les données disponibles sont conservées ; réconciliez ou abandonnez uniquement l’entrée ciblée.";
  }
  if (lock.status === "migration_requires_web_locks") {
    return "Une observation d’un ancien format doit être migrée. Web Locks est indisponible : aucune donnée locale n’a été modifiée et toute publication reste bloquée.";
  }
  if (lock.status === "migration_failed") {
    return "La migration sûre de l’observation locale a échoué. Les données d’origine sont conservées et toute publication reste bloquée.";
  }
  if (lock.status === "conflict") return fieldObservationConflictMessage();
  if (lock.status === "invalid") {
    return "Le contexte canonique de l’observation précédente est introuvable. Utilisez « Actualiser le contexte » avant toute nouvelle tentative.";
  }
  if (lock.status === "unreadable" || lock.status === "persistence_missing" || lock.persistence_missing) {
    return "Le verrou local de l’observation précédente a disparu ou est illisible. La page reste bloquée jusqu’à une réconciliation ou un abandon explicite.";
  }
  return "Une observation précédente attend encore une réconciliation. Son UUID et son contenu d’origine restent prioritaires ; réconciliez-la avant d’envoyer des modifications.";
}

function readPendingFieldObservation(key, expectedContext) {
  let raw;
  try {
    raw = localStorage.getItem(key);
  } catch (_error) {
    return { available: false, value: null, reason: "storage" };
  }
  if (raw === null) return { available: true, value: null };
  try {
    const value = JSON.parse(raw);
    if (validPendingFieldObservation(value, expectedContext)) return { available: true, value };
    const migrated = migratedLegacyPendingFieldObservation(value, expectedContext);
    if (migrated) {
      return { available: true, value: migrated, migrated: true };
    }
  } catch (_error) {
    // The cleanup is best-effort only: corruption must remain blocking for this page.
  }
  return { available: false, value: null, reason: "corrupt" };
}

function recoveredFieldObservationContext(pending) {
  return Object.freeze({
    decision_id: pending.payload.decision_id,
    execution_id: pending.payload.execution_id || null,
    night_date: null,
    source: "recovered",
    timezone: pending.timezone,
    site_identity: siteConfigurationIdentity() || JSON.stringify({recovered_timezone: pending.timezone}),
    mission_id: null,
  });
}

function pendingFieldObservationInventory() {
  const entries = [];
  const corruptions = [];
  const migrations = [];
  try {
    let legacyLock = null;
    try {
      const lockRaw = localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY);
      const candidate = lockRaw === null ? null : JSON.parse(lockRaw);
      if (candidate?.version === 1) legacyLock = candidate;
    } catch (_error) {
      // The persisted lock is diagnosed separately; pending data must still be inventoried.
    }
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (typeof key !== "string" || !key.startsWith(FIELD_OBSERVATION_PENDING_PREFIX)) continue;
      const raw = localStorage.getItem(key);
      let pending;
      try {
        pending = JSON.parse(raw);
      } catch (_error) {
        corruptions.push(Object.freeze({key, reason: "invalid_json", raw}));
        continue;
      }
      if (!plainObservationRecord(pending) || !plainObservationRecord(pending.payload)) {
        corruptions.push(Object.freeze({key, reason: "invalid_shape", raw}));
        continue;
      }
      const legacyContext = legacyLock?.key === key ? legacyLock.context : null;
      const pendingTimezone = pending.timezone || legacyContext?.timezone || siteTimezone();
      const context = pending.version === PENDING_FIELD_OBSERVATION_VERSION
        ? recoveredFieldObservationContext(pending)
        : Object.freeze({
          decision_id: pending.payload.decision_id,
          execution_id: pending.payload.execution_id || null,
          night_date: legacyContext?.night_date || null,
          source: legacyContext?.source || "recovered",
          timezone: pendingTimezone,
          site_identity: legacyContext?.site_identity
            || siteConfigurationIdentity() || JSON.stringify({recovered_timezone: pendingTimezone}),
          mission_id: legacyContext?.mission_id || null,
        });
      if (key !== fieldObservationContextKey(context)) {
        corruptions.push(Object.freeze({key, reason: "context_key_mismatch", raw}));
        continue;
      }
      if (!validPendingFieldObservation(pending, context)) {
        const migrated = migratedLegacyPendingFieldObservation(pending, context);
        if (migrated) {
          const entry = Object.freeze({key, pending: migrated, context, status: "pending"});
          entries.push(entry);
          migrations.push(Object.freeze({key, raw, pending: migrated}));
          continue;
        }
        if (exactObservationKeys(pending, ["payload", "snapshot"])) {
          corruptions.push(Object.freeze({key, reason: "legacy_timezone_unavailable", raw}));
          continue;
        }
        corruptions.push(Object.freeze({key, reason: "invalid_envelope", raw}));
        continue;
      }
      entries.push(Object.freeze({key, pending, context, status: "pending"}));
    }
  } catch (_error) {
    return {available: false, entries: [], corruptions: [], migrations: []};
  }
  entries.sort((left, right) => left.key.localeCompare(right.key));
  corruptions.sort((left, right) => left.key.localeCompare(right.key));
  return {available: true, entries, corruptions, migrations};
}

function migrateLegacyFieldObservationsUnlocked(inventory) {
  try {
    for (const migration of inventory.migrations || []) {
      if (localStorage.getItem(migration.key) !== migration.raw) return false;
    }
    for (const migration of inventory.migrations || []) {
      localStorage.setItem(migration.key, JSON.stringify(migration.pending));
    }
    return true;
  } catch (_error) {
    return false;
  }
}

function installInventoriedFieldObservationLockUnlocked(lock) {
  try {
    const before = localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY);
    const raw = JSON.stringify(storedFieldObservationLockValue(lock));
    localStorage.setItem(FIELD_OBSERVATION_LOCK_KEY, raw);
    const confirmedRaw = localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY);
    if (confirmedRaw !== raw) {
      adoptStoredFieldObservationLockOrBlock(confirmedRaw);
      return false;
    }
    // A synchronous storage section cannot detect every cross-process race. Re-read and
    // fail closed; Web Locks is used for live acquisitions when the browser supports it.
    if (before !== null && before === raw) {
      adoptFieldObservationLock(lock);
      return true;
    }
    adoptFieldObservationLock(lock);
    return true;
  } catch (_error) {
    adoptFieldObservationLock({...lock, persistence_missing: true});
    return false;
  }
}

function acquireFieldObservationLockUnlocked(candidate) {
  // The candidate may have been captured before this lock reloaded the journal.
  // Never reacquire or assign a new epoch to a compacted/resolved identity.
  if (fieldObservationRecoveryRetired.has(fieldObservationEntryId(candidate))
      || (candidate.pending?.recovery_sequence !== undefined
        && candidate.pending.recovery_sequence <= fieldObservationRecoveryJournal.resolved_watermark)) return false;
  const candidateRaw = JSON.stringify(storedFieldObservationLockValue(candidate));
  const pendingRaw = JSON.stringify(candidate.pending);
  try {
    const currentRaw = localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY);
    if (currentRaw !== null) {
      adoptStoredFieldObservationLockOrBlock(currentRaw);
      return false;
    }
    const inventory = pendingFieldObservationInventory();
    if (!inventory.available || inventory.corruptions.length > 0) {
      adoptFieldObservationLock({status: "unreadable", persistence_missing: true});
      return false;
    }
    const unrelated = inventory.entries.filter((entry) => entry.key !== candidate.key
      || JSON.stringify(entry.pending) !== pendingRaw);
    if (unrelated.length > 0) {
      rebuildPendingFieldObservationInventoryUnlocked();
      return false;
    }
    const existingPending = localStorage.getItem(candidate.key);
    if (existingPending !== null && existingPending !== pendingRaw) return false;
    localStorage.setItem(FIELD_OBSERVATION_LOCK_KEY, candidateRaw);
    let confirmedRaw = localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY);
    if (confirmedRaw !== candidateRaw) {
      adoptStoredFieldObservationLockOrBlock(confirmedRaw);
      return false;
    }
    if (existingPending === null) localStorage.setItem(candidate.key, pendingRaw);
    confirmedRaw = localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY);
    if (confirmedRaw !== candidateRaw || localStorage.getItem(candidate.key) !== pendingRaw) {
      adoptStoredFieldObservationLockOrBlock(confirmedRaw);
      return false;
    }
    adoptFieldObservationLock(candidate);
    return true;
  } catch (_error) {
    adoptFieldObservationLock({...candidate, persistence_missing: true});
    return false;
  }
}

// The full serialized tuple is collision-free: identity never falls back to a key.
// Status/context display fields are mutable; source, generation and raw payload are not.
function fieldObservationEntryId(entry) {
  return JSON.stringify([entry.origin || "pending_storage", entry.key,
    entry.generation || (entry.pending ? fieldObservationLockGeneration(entry.pending) : null),
    entry.pending?.payload?.observation_id || null,
    entry.raw !== undefined ? entry.raw : JSON.stringify(entry.pending)]);
}

function sameFieldObservationArtifact(left, right) {
  return left.key === right.key
    && (left.pending ? JSON.stringify(left.pending) === JSON.stringify(right.pending)
      && (left.generation || fieldObservationLockGeneration(left.pending))
        === (right.generation || fieldObservationLockGeneration(right.pending))
      : left.raw === right.raw);
}

function fieldObservationArtifacts(lock) {
  return {entries: lock?.pending ? [lock] : lock?.entries || [],
    corruptions: lock?.corruptions || []};
}

function forgetResolvedFieldObservationArtifact(entry) {
  const lock = state.fieldObservationLock;
  const artifacts = fieldObservationArtifacts(lock);
  markResolvedFieldObservationRecovery(entry);
  const keep = candidate => fieldObservationEntryId(candidate) !== fieldObservationEntryId(entry);
  const entries = artifacts.entries.filter(keep);
  const corruptions = artifacts.corruptions.filter(keep);
  adoptFieldObservationLock(entries.length || corruptions.length
    ? {...lock, key: undefined, pending: undefined, entries, corruptions} : null);
}

function inventoriedFieldObservationLock(inventory) {
  const current = persistedInventoryFieldObservationLock(inventory);
  const memory = fieldObservationArtifacts(state.fieldObservationLock);
  const disk = fieldObservationArtifacts(current);
  const missingEntries = memory.entries.filter(entry =>
    !disk.entries.some(candidate => sameFieldObservationArtifact(entry, candidate)));
  const missingCorruptions = memory.corruptions.filter(entry =>
    !disk.corruptions.some(candidate => sameFieldObservationArtifact(entry, candidate)));
  if (!missingEntries.length && !missingCorruptions.length) return current;
  return {version: FIELD_OBSERVATION_LOCK_VERSION,
    generation: current?.generation || state.fieldObservationLock?.generation || "memory-inventory",
    status: current ? "inconsistent_persistence" : "persistence_missing",
    persistence_missing: !current,
    entries: [...disk.entries, ...missingEntries],
    corruptions: [...disk.corruptions, ...missingCorruptions],
    diagnostic: "unresolved_memory_artifacts"};
}

function persistedInventoryFieldObservationLock(inventory) {
  if (!inventory.available) return {status: "unreadable", persistence_missing: true};
  const persisted = persistedFieldObservationLock();
  if (!persisted.available) {
    if (typeof persisted.raw !== "string") return {status: "unreadable", persistence_missing: true};
    const artifact = {origin: "global_lock", key: FIELD_OBSERVATION_LOCK_KEY,
      raw: persisted.raw, reason: "invalid_global_lock"};
    const corruption = Object.freeze({...artifact, entry_id: fieldObservationEntryId(artifact)});
    return {version: FIELD_OBSERVATION_LOCK_VERSION, generation: "invalid-global-lock",
      status: "inconsistent_persistence", entries: inventory.entries,
      corruptions: [...inventory.corruptions, corruption]};
  }
  const entries = inventory.entries.map((entry) => {
    const persistedEntry = persisted.lock?.entries?.find((candidate) => sameFieldObservationArtifact(candidate, entry));
    const status = persistedEntry?.status || (persisted.lock?.key === entry.key
      && sameFieldObservationArtifact(persisted.lock, entry)
      ? persisted.lock.status : entry.status);
    return Object.freeze({...entry, status});
  });
  const corruptions = inventory.corruptions;
  if (persisted.lock) {
    const aggregate = ["multiple_pending", "corrupt_pending"].includes(persisted.lock.status);
    const originals = aggregate ? persisted.lock.entries : [persisted.lock];
    const missing = originals.some((original) => !entries.some((entry) => sameFieldObservationArtifact(original, entry)));
    const corruptMissing = (persisted.lock.corruptions || []).some((original) =>
      !corruptions.some((entry) => sameFieldObservationArtifact(original, entry)));
    const divergent = entries.filter((entry) => !originals.some((original) => sameFieldObservationArtifact(original, entry)));
    const unrelatedCorruption = corruptions.some((entry) => !(persisted.lock.corruptions || []).some((original) =>
      sameFieldObservationArtifact(original, entry)));
    if (missing || corruptMissing || divergent.length > 0 || unrelatedCorruption) {
      return {
        version: FIELD_OBSERVATION_LOCK_VERSION, generation: persisted.lock.generation,
        status: "inconsistent_persistence",
        entries: [...originals.map((entry) => Object.freeze({...entry,
          generation: entry.generation || fieldObservationLockGeneration(entry.pending), origin: "global_lock"})),
          ...entries.map((entry) => Object.freeze({...entry, origin: "pending_storage"}))],
        corruptions: [...(persisted.lock.corruptions || []).map((entry) => ({...entry, origin: "global_lock"})),
          ...corruptions],
        persisted_lock: persisted.lock,
        diagnostic: "lock_inventory_missing_or_mismatched",
      };
    }
    if (!aggregate) return {...persisted.lock, pending: entries[0].pending};
  }
  if (!persisted.lock && entries.length === 0 && corruptions.length === 0) return null;
  if (corruptions.length > 0 && entries.length <= 1) {
    return {
      version: FIELD_OBSERVATION_LOCK_VERSION,
      generation: `corrupt-${entries.length}-${corruptions.length}`,
      status: "corrupt_pending", entries, corruptions,
    };
  }
  if (entries.length > 1) {
    const generation = `multiple-${entries.map((entry) => entry.pending.payload.observation_id).sort().join("-")}`;
    return {
      version: FIELD_OBSERVATION_LOCK_VERSION,
      generation: generation.slice(0, 128),
      status: "multiple_pending", entries,
      ...(corruptions.length > 0 ? {corruptions} : {}),
    };
  }
  if (entries.length === 1) {
    const entry = entries[0];
    return {
      version: FIELD_OBSERVATION_LOCK_VERSION,
      generation: fieldObservationLockGeneration(entry.pending),
      status: entry.status || "pending", key: entry.key, pending: entry.pending, context: entry.context,
    };
  }
  return null;
}

// Migration diagnostics decorate the merged inventory; they never replace its artifacts.
function fieldObservationMigrationDiagnostic(inventory, status) {
  const merged = inventoriedFieldObservationLock(inventory);
  const artifacts = fieldObservationArtifacts(merged);
  return {...merged, key: undefined, pending: undefined, status,
    entries: artifacts.entries, corruptions: artifacts.corruptions,
    migration_diagnostic: status, migrations: inventory.migrations};
}

function rebuildPendingFieldObservationInventoryUnlocked() {
  let inventory = pendingFieldObservationInventory();
  if (!inventory.available) {
    adoptFieldObservationLock(inventoriedFieldObservationLock(inventory));
    return false;
  }
  if (inventory.migrations.length > 0) {
    if (!migrateLegacyFieldObservationsUnlocked(inventory)) {
      adoptFieldObservationLock(fieldObservationMigrationDiagnostic(inventory, "migration_failed"));
      return false;
    }
    inventory = pendingFieldObservationInventory();
  }
  const lock = inventoriedFieldObservationLock(inventory);
  if (["inconsistent_persistence", "persistence_missing", "unreadable", "migration_failed"].includes(lock?.status)) {
    adoptFieldObservationLock(lock);
    return false;
  }
  if (!lock) {
    try {
      localStorage.removeItem(FIELD_OBSERVATION_LOCK_KEY);
      adoptFieldObservationLock(null);
      return true;
    } catch (_error) {
      adoptFieldObservationLock({status: "persistence_missing", persistence_missing: true});
      return false;
    }
  }
  return installInventoriedFieldObservationLockUnlocked(lock);
}

async function restorePendingFieldObservationInventory() {
  if (state.observationBusy) invalidateFieldObservationOperation();
  state.fieldObservationInventoryReady = false;
  const inventory = pendingFieldObservationInventory();
  let diagnostic = inventoriedFieldObservationLock(inventory);
  if (inventory.migrations?.length > 0 && !webLocksAvailable()) {
    diagnostic = fieldObservationMigrationDiagnostic(inventory, "migration_requires_web_locks");
  }
  if (diagnostic) adoptFieldObservationLock(diagnostic);
  else if (inventory.available) adoptFieldObservationLock(null);
  if (diagnostic?.status === "migration_requires_web_locks") {
    updateFieldObservationSubmitState();
    return false;
  }
  const result = await withFieldObservationWebLock(rebuildPendingFieldObservationInventoryUnlocked);
  state.fieldObservationInventoryReady = result.executed;
  updateFieldObservationSubmitState();
  return result.executed && result.value === true;
}

function resetFieldObservationForm() {
  const form = document.querySelector("#field-observation-form");
  for (const input of form.querySelectorAll("[data-observation-choice]")) input.value = "";
  for (const input of form.querySelectorAll('input[type="number"]')) input.value = "";
  for (const input of form.querySelectorAll('input[type="radio"]')) input.checked = false;
  for (const select of form.querySelectorAll("select")) select.selectedIndex = 0;
  document.querySelector(".observation-advanced").open = document.documentElement?.dataset.uiMode === "pro";
}

function setOptionalObservationValue(selector, value) {
  document.querySelector(selector).value = value === null || value === undefined ? "" : String(value);
}

function unreadablePendingObservationMessage() {
  return "Le brouillon local est illisible : la sécurité d’idempotence n’est plus garantie. Rechargez la page ou réinitialisez explicitement avant tout nouvel envoi.";
}

function blockUnreadablePendingObservation(key) {
  if (!(state.unreadableFieldObservationContextKeys instanceof Set)) {
    state.unreadableFieldObservationContextKeys = new Set();
  }
  state.unreadableFieldObservationContextKeys.add(key);
}

function unreadablePendingObservationBlocked(key) {
  return state.unreadableFieldObservationContextKeys instanceof Set
    && state.unreadableFieldObservationContextKeys.has(key);
}

function syncFieldObservationContext() {
  const dialog = document.querySelector("#field-observation-dialog");
  if (!dialog.open || !state.fieldObservationDraftContext) return;
  if (sameFieldObservationContext(state.fieldObservationDraftContext, activeObservationContext())) return;
  state.outcomeToken = (state.outcomeToken || 0) + 1;
  state.outcomeLineageGeneration = (state.outcomeLineageGeneration || 0) + 1;
  state.outcomeLineageStatus = "pending";
  renderSavedFieldObservations();
  invalidateFieldObservationOperation();
  state.fieldObservationContextInvalid = true;
  updateFieldObservationSubmitState();
  observationMessage(
    "La décision ou la session a changé. Cet éditeur est bloqué pour éviter un rattachement incorrect. Fermez-le puis rouvrez-le.",
    { error: true },
  );
}

function restorePendingFieldObservation() {
  const context = state.fieldObservationDraftContext;
  if (!context || state.fieldObservationContextInvalid || fieldObservationDraft()) return;
  const decisionId = context?.decision_id;
  const executionId = context?.execution_id || null;
  if (!decisionId) return;
  const key = pendingObservationKey(decisionId, executionId);
  if (state.fieldObservationLock && state.fieldObservationLock.key !== key) {
    updateFieldObservationSubmitState();
    observationMessage(fieldObservationLockMessage(), { error: true });
    return;
  }
  if (unreadablePendingObservationBlocked(key)) {
    observationMessage(unreadablePendingObservationMessage(), { error: true });
    return;
  }
  const storedPending = readPendingFieldObservation(key, context);
  if (!storedPending.available) {
    if (storedPending.reason === "corrupt") {
      blockUnreadablePendingObservation(key);
      observationMessage(unreadablePendingObservationMessage(), { error: true });
    } else {
      observationMessage("Le stockage local est indisponible : impossible de restaurer une saisie en attente.", { error: true });
    }
    return;
  }
  const pending = state.fieldObservationLock?.key === key
    ? state.fieldObservationLock.pending : storedPending.value;
  const payload = pending?.payload;
  if (!payload || payload.decision_id !== decisionId || (payload.execution_id || null) !== executionId) return;
  if (!state.fieldObservationLock) {
    adoptFieldObservationLock({
      version: FIELD_OBSERVATION_LOCK_VERSION,
      generation: fieldObservationLockGeneration(pending),
      status: "pending", key, pending, context: Object.freeze({...context}),
    });
  }
  document.querySelector("#observation-observed-at").value = pending.observed_at_local;
  renderObservationLinkage();
  document.querySelector("#observation-clouds").value = payload.conditions?.cloud_state || "";
  document.querySelector("#observation-transparency").value = payload.conditions?.transparency || "";
  setOptionalObservationValue("#observation-wind", payload.conditions?.wind_speed_kmh);
  setOptionalObservationValue("#observation-wind-strength", payload.conditions?.wind_strength);
  setOptionalObservationValue("#observation-wind-impact", payload.conditions?.wind_impact);
  setOptionalObservationValue("#observation-temperature", payload.conditions?.temperature_c);
  setOptionalObservationValue("#observation-humidity", payload.conditions?.relative_humidity_percent);
  document.querySelector("#observation-seeing").value = payload.conditions?.seeing || "";
  document.querySelector("#observation-moon-halo").value = payload.conditions?.moon_halo == null ? "" : String(payload.conditions.moon_halo);
  const surface = payload.conditions?.surface_condition;
  const surfaceSelector = surface === null ? null : OBSERVATION_SURFACE_INPUTS[surface];
  const surfaceInput = surfaceSelector ? document.querySelector(surfaceSelector) : null;
  if (surfaceInput) surfaceInput.checked = true;
  setOptionalObservationValue("#observation-attempted-frames", payload.acquisition?.attempted_frames);
  setOptionalObservationValue("#observation-usable-frames", payload.acquisition?.usable_frames);
  document.querySelector("#observation-stop-reason").value = payload.acquisition?.stop_reason || "";
  setOptionalObservationValue("#observation-hfr", payload.technical?.hfr);
  document.querySelector("#observation-hfr-unit").value = payload.technical?.hfr_unit || "px";
  setOptionalObservationValue("#observation-guiding", payload.technical?.guiding_rms_arcsec);
  updateFieldObservationSubmitState();
  observationMessage(state.fieldObservationLock?.status === "conflict"
    ? fieldObservationConflictMessage()
    : "Saisie restaurée après une confirmation réseau incomplète. L’UUID d’origine sera réutilisé.",
  { error: state.fieldObservationLock?.status === "conflict" });
}

function beginFieldObservationOperation(kind, lock = state.fieldObservationLock) {
  invalidateRecentDecisions();
  const abortController = typeof AbortController === "function" ? new AbortController() : null;
  const operation = Object.freeze({
    token: ++fieldObservationOperationGeneration,
    kind,
    rootGeneration: state.fieldObservationLock?.generation || null,
    lockGeneration: lock?.generation || null,
    entryId: lock?.key ? fieldObservationEntryId(lock) : null,
    lockKey: lock?.key || null,
    observationId: lock?.pending?.payload?.observation_id || null,
    abortController,
    results: {network_result: null, recovery_cleanup_result: null},
  });
  activeFieldObservationOperation = operation;
  state.observationBusy = true;
  updateFieldObservationSubmitState();
  return operation;
}

function fieldObservationOperationCurrent(operation) {
  if (activeFieldObservationOperation?.token !== operation?.token
      || !state.observationBusy
      || (state.fieldObservationLock?.generation || null) !== operation.rootGeneration) return false;
  if (state.fieldObservationLock?.key) return fieldObservationEntryId(state.fieldObservationLock) === operation.entryId;
  const entry = state.fieldObservationLock?.entries?.find((candidate) => fieldObservationEntryId(candidate) === operation.entryId);
  return Boolean(entry || (operation.lockKey === null && operation.observationId === null));
}

function invalidateFieldObservationOperation() {
  invalidateRecentDecisions();
  activeFieldObservationOperation?.abortController?.abort();
  fieldObservationOperationGeneration += 1;
  activeFieldObservationOperation = null;
  state.observationBusy = false;
}

function finishFieldObservationOperation(operation) {
  if (activeFieldObservationOperation?.token !== operation?.token) return false;
  activeFieldObservationOperation = null;
  state.observationBusy = false;
  updateFieldObservationSubmitState();
  return true;
}

function staleFieldObservationOperationError() {
  const error = new Error("stale_field_observation_operation");
  error.staleFieldObservationOperation = true;
  return error;
}

// Each network phase has 15 seconds, including response decoding. Retry always
// starts with the canonical UUID GET; a timeout never destroys the pending envelope.
const FIELD_OBSERVATION_NETWORK_TIMEOUT_MS = 15000;
async function fieldObservationNetworkRequest(url, options = {}, consume = async (response) => response) {
  const controller = new AbortController();
  const parent = options.signal;
  let timer;
  let abort;
  const cancelled = new Promise((_resolve, reject) => {
    abort = () => { controller.abort(); reject(staleFieldObservationOperationError()); };
    if (parent?.aborted) abort();
    else parent?.addEventListener("abort", abort, {once: true});
    timer = setTimeout(() => {
      const error = new Error("field_observation_network_timeout");
      error.networkTimeout = true;
      reject(error);
      controller.abort();
    }, FIELD_OBSERVATION_NETWORK_TIMEOUT_MS);
  });
  try {
    return await Promise.race([cancelled, (async () => {
      const response = await fetch(url, {...options, signal: controller.signal});
      return consume(response);
    })()]);
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort", abort);
  }
}

async function storedFieldObservation(observationId, operation = null, signal = undefined) {
  const stored = await fieldObservationNetworkRequest(
    `/v1/field-observations/${encodeURIComponent(observationId)}`, {signal: signal || operation?.abortController?.signal}, async (response) => {
      if (response.status === 404) return null;
      if (!response.ok) throw await sessionHttpError(response);
      return response.json();
    });
  if (operation && !fieldObservationOperationCurrent(operation)) throw staleFieldObservationOperationError();
  return stored;
}

function storedObservationMatchesPayload(stored, payload) {
  const normalizeDate = (value) => value == null ? null : new Date(value).toISOString();
  return stored?.observation_id === payload.observation_id
    && stored.decision_id === payload.decision_id
    && (stored.execution_id || null) === (payload.execution_id || null)
    && normalizeDate(stored.observed_at_utc) === normalizeDate(payload.observed_at_utc)
    && normalizeDate(stored.recorded_at_utc) === normalizeDate(payload.recorded_at_utc)
    && (stored.supersedes_observation_id || null) === (payload.supersedes_observation_id || null)
    && JSON.stringify(stored.conditions) === JSON.stringify(payload.conditions)
    && JSON.stringify(stored.acquisition) === JSON.stringify(payload.acquisition)
    && JSON.stringify(stored.technical) === JSON.stringify(payload.technical)
    && stored.quality?.confidence === payload.confidence
    && JSON.stringify(stored.quality?.flags || []) === JSON.stringify(payload.quality_flags);
}

function observationConflictError() {
  const error = new Error("field_observation_conflict");
  error.status = 409;
  return error;
}

// Outcome state is independent of observation publication and pending recovery.
function outcomeContextMatches(observation, context = state.outcomeContext) {
  return Boolean(context && observation.decision_id === context.decision_id
    && (observation.execution_id ?? null) === (context.execution_id ?? null));
}

function outcomeObservationHistory() {
  const items = state.allObservationsForDecision || [];
  const byId = new Map(items.map(item => [item.observation_id, item]));
  const replacements = new Map();
  let coherent = byId.size === items.length;
  for (const item of items) {
    const parent = item.supersedes_observation_id;
    if (!parent) continue;
    if (!byId.has(parent) || replacements.has(parent)) coherent = false;
    replacements.set(parent, item.observation_id);
    const seen = new Set([item.observation_id]);
    let cursor = parent;
    while (cursor && byId.has(cursor)) {
      if (seen.has(cursor)) { coherent = false; break; }
      seen.add(cursor);
      cursor = byId.get(cursor).supersedes_observation_id;
    }
  }
  return {replacements, coherent};
}

function outcomeCanCreate(observationId) {
  const history = outcomeObservationHistory();
  return state.outcomeLineageStatus === "ready" && history.coherent && !history.replacements.has(observationId)
    && (state.visibleObservationsForContext || []).some(item => item.observation_id === observationId);
}

function outcomeActiveObservations() {
  const history = outcomeObservationHistory();
  return state.outcomeLineageStatus === "ready" && history.coherent ? (state.visibleObservationsForContext || [])
    .filter(item => !history.replacements.has(item.observation_id))
    .sort((a, b) => {
      const time = item => Number.isFinite(Date.parse(item.observed_at_utc)) ? Date.parse(item.observed_at_utc) : 0;
      return time(b) - time(a) || (a.observation_id < b.observation_id ? 1 : a.observation_id > b.observation_id ? -1 : 0);
    }) : [];
}

function selectDefaultOutcomeObservation() {
  if (state.outcomeManualObservationId && (state.visibleObservationsForContext || [])
      .some(item => item.observation_id === state.outcomeManualObservationId)) {
    state.outcomeObservationId = state.outcomeManualObservationId;
    return;
  }
  state.outcomeManualObservationId = null;
  state.outcomeObservationId = outcomeActiveObservations()[0]?.observation_id || null;
}

function clearOutcomePresentation() {
  const trace = document.querySelector("#outcome-trace");
  if (trace) trace.textContent = "";
  const result = document.querySelector("#outcome-result");
  if (result.dataset) {
    delete result.dataset.comparisonState;
    delete result.dataset.simpleText;
    delete result.dataset.proText;
  }
}

function rememberConfirmedFieldObservation(observation) {
  if (!observation?.observation_id) return;
  state.fieldObservationConfirmationGeneration = (state.fieldObservationConfirmationGeneration || 0) + 1;
  state.recentFieldObservationConfirmations ||= [];
  state.recentFieldObservationConfirmations = [observation, ...state.recentFieldObservationConfirmations
    .filter(item => item.observation_id !== observation.observation_id)];
  if (!outcomeContextMatches(observation)) return;
  if (state.outcomeLineageStatus === "pending") {
    state.outcomeLineageConfirmations ||= [];
    state.outcomeLineageConfirmations.push(observation);
  }
  state.allObservationsForDecision = [observation, ...(state.allObservationsForDecision || [])
    .filter(item => item.observation_id !== observation.observation_id)];
  state.visibleObservationsForContext ||= [];
  state.visibleObservationsForContext = [observation, ...state.visibleObservationsForContext
    .filter(item => item.observation_id !== observation.observation_id)];
  if (state.outcomeLineageStatus === "ready") selectDefaultOutcomeObservation();
  else state.outcomeObservationId ||= observation.observation_id;
  // A convenience pointer only: reload must read the server list before enabling Outcome.
  try { localStorage.setItem("astropilot.recent-observation-context.v1", JSON.stringify({
    decision_id: observation.decision_id, execution_id: observation.execution_id || null,
  })); } catch (_error) { /* confirmation does not depend on local storage */ }
  state.outcomeToken = (state.outcomeToken || 0) + 1;
  renderSavedFieldObservations();
  clearOutcomePresentation();
  document.querySelector("#outcome-result").textContent = state.outcomeLineageStatus === "ready"
    ? "Observation enregistrée. Consultez la comparaison ou cliquez sur « Comparer avec la prévision »."
    : "Observation récemment confirmée. Supersession inconnue : attendez la lecture canonique ou rouvrez cet éditeur pour réessayer.";
}

function savedObservationTime(value, timezone) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Heure du relevé non disponible";
  try {
    return new NightMeritTime.DateTimeFormat("fr-CH", {timeZone: timezone || "UTC",
      year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit",
      timeZoneName: "shortOffset"}).format(new Date(value));
  } catch (_) { return `${new Date(value).toISOString()} (UTC)`; }
}

async function openSavedObservationLibrary() {
  if (state.observationBusy || ui.observation.open) return;
  const dialog = document.querySelector("#saved-observations-dialog");
  state.savedObservationLibrary = {generation: (state.savedObservationLibrary?.generation || 0) + 1, cursor: null};
  dialog.showModal();
  await loadSavedObservationLibrary(false);
}

async function loadSavedObservationLibrary(more = false) {
  const library = state.savedObservationLibrary;
  if (!library || library.loading) return;
  library.loading = true;
  const generation = ++library.generation;
  const dialog = document.querySelector("#saved-observations-dialog");
  const status = document.querySelector("#saved-observations-status");
  const list = document.querySelector("#saved-observations-list");
  const next = document.querySelector("#saved-observations-more");
  const retry = document.querySelector("#saved-observations-retry");
  const dataContext = document.querySelector("#saved-observations-data-context");
  if (dataContext) dataContext.hidden = true;
  if (!more) {list.replaceChildren(); library.cursor = null;}
  status.textContent = "Lecture des observations enregistrées…";
  next.hidden = retry.hidden = true;
  const current = () => state.savedObservationLibrary === library && library.generation === generation && dialog.open;
  try {
    const query = library.cursor ? `?before=${encodeURIComponent(library.cursor)}` : "";
    const data = await fieldObservationNetworkRequest(`/v1/field-observations${query}`, {method: "GET"}, async response => {
      if (!response.ok) throw await sessionHttpError(response);
      return response.json();
    });
    if (!current()) return;
    if (!Array.isArray(data.items) || !(data.next_before === null || typeof data.next_before === "string")
      || data.items.some(item => typeof item?.observation?.observation_id !== "string")) throw new Error("invalid_observation_page");
    for (const item of data.items) {
      const observation = item.observation, context = item.context;
      const card = document.createElement("article"); card.className = "saved-observation-card";
      const heading = document.createElement("h3"); heading.textContent = savedObservationTime(observation.observed_at_utc, context?.timezone);
      const site = document.createElement("p");
      const configuredSite = state.configuration?.site;
      const matchesSite = context && Number.isFinite(context.latitude) && Number.isFinite(context.longitude)
        && context.latitude === configuredSite?.latitude && context.longitude === configuredSite?.longitude;
      site.textContent = `Site : ${context?.site_name || (matchesSite ? configuredSite.name : null)
        || (Number.isFinite(context?.latitude) && Number.isFinite(context?.longitude) ? `${context.latitude}, ${context.longitude}` : "non documenté")}`;
      const open = document.createElement("button"); open.type = "button"; open.className = "primary-button";
      open.textContent = "Ouvrir ce relevé";
      open.disabled = typeof observation.decision_id !== "string" || !observation.decision_id;
      open.addEventListener("click", () => openSavedObservationRecord(item));
      card.append(heading, site, open);
      if (open.disabled) {
        const note = document.createElement("p"); note.textContent = "Ancien relevé sans décision associée : comparaison indisponible."; card.append(note);
      }
      list.append(card);
    }
    library.cursor = data.next_before;
    next.hidden = !library.cursor;
    if (dataContext) dataContext.hidden = Boolean(list.children.length);
    status.textContent = list.children.length ? "Choisissez un relevé pour le consulter et voir sa comparaison." : "Aucune observation enregistrée dans ce profil. Les relevés d’une autre copie de test ne sont pas importés automatiquement.";
  } catch (_) {
    if (!current()) return;
    status.textContent = "La liste des observations n’a pas pu être chargée complètement. Vos relevés sont conservés. Réessayez la lecture.";
    retry.hidden = false;
  } finally {library.loading = false;}
}

async function openSavedObservationRecord(item) {
  if (state.observationBusy) return;
  const observation = item.observation;
  const context = {decision_id: observation.decision_id, execution_id: observation.execution_id ?? null,
    timezone: item.context?.timezone || null};
  document.querySelector("#saved-observations-dialog").close();
  invalidateFieldObservationOperation();
  state.fieldObservationDraftContext = Object.freeze(context);
  state.fieldObservationContextInvalid = true;
  setFieldObservationEditorDisabled(true);
  ui.observation.dataset.readOnly = "true";
  document.querySelector("#observation-title").textContent = "Observation enregistrée";
  document.querySelector("#observation-time-summary").textContent = savedObservationTime(observation.observed_at_utc, context.timezone);
  document.querySelector("#observation-context-decision").textContent = "Consultation d’un relevé enregistré";
  document.querySelector("#observation-linkage").textContent = observation.execution_id ? "Liée à une session" : "Sans séance photo photo";
  ui.observation.showModal();
  await loadSavedFieldObservations(context);
  if (!ui.observation.open || state.fieldObservationDraftContext !== context) return;
  if (state.outcomeLineageStatus !== "ready") return;
  if (!(state.visibleObservationsForContext || []).some(o => o.observation_id === observation.observation_id)) {
    state.outcomeManualObservationId = state.outcomeObservationId = null;
    renderSavedFieldObservations();
    document.querySelector("#saved-observation-details").textContent = "";
    document.querySelector("#outcome-result").textContent = "Ce relevé n’a pas été retrouvé. Rechargez la liste. Aucun autre relevé n’a été sélectionné.";
    return;
  }
  state.outcomeManualObservationId = state.outcomeObservationId = observation.observation_id;
  renderSavedFieldObservations();
  await consultOutcomeEvaluation(false);
}

function renderSavedObservationDetails() {
  const observation = state.visibleObservationsForContext?.find(o => o.observation_id === state.outcomeObservationId);
  if (!observation) {
    document.querySelector("#saved-observation-details").textContent = "";
    return;
  }
  const conditions = observation.conditions || {};
  const labels = {clear: "Dégagé", few: "Quelques nuages", partly_cloudy: "Partiellement couvert", mostly_cloudy: "Très nuageux", overcast: "Couvert", dry: "Sèche", damp: "Humide", dew_present: "Rosée"};
  const lines = [];
  if (conditions.cloud_state) lines.push(`Nuages : ${labels[conditions.cloud_state] || conditions.cloud_state}`);
  if (conditions.wind_strength) lines.push(`Vent ressenti : ${OBSERVATION_WIND_STRENGTH[conditions.wind_strength] || conditions.wind_strength}`);
  if (conditions.wind_impact) lines.push(`Effet du vent sur la prise de vue : ${OBSERVATION_WIND_IMPACT[conditions.wind_impact] || conditions.wind_impact}`);
  if (conditions.surface_condition) lines.push(`Surface : ${labels[conditions.surface_condition] || conditions.surface_condition}`);
  for (const [key, label, unit] of [["temperature_c", "Température", "°C"], ["relative_humidity_percent", "Humidité", "%"], ["wind_speed_kmh", "Vent", "km/h"]]) {
    if (Number.isFinite(conditions[key])) lines.push(`${label} : ${conditions[key]} ${unit}`);
  }
  document.querySelector("#saved-observation-details").textContent = lines.length ? lines.join("\n") : "Aucune de ces conditions n’a été renseignée dans ce relevé.";
  document.querySelector("#observation-time-summary").textContent = savedObservationTime(observation.observed_at_utc, state.fieldObservationDraftContext?.timezone);
}

function renderSavedFieldObservations() {
  if (typeof ui !== "undefined" && ui.observation?.dataset?.readOnly === "true") renderSavedObservationDetails();
  const select = document.querySelector("#outcome-observation");
  if (!select) return;
  select.innerHTML = "";
  const history = outcomeObservationHistory();
  const activeCount = outcomeActiveObservations().length;
  for (const item of state.visibleObservationsForContext || []) {
    const option = document.createElement("option");
    option.value = item.observation_id;
    option.textContent = `${item.observed_at_utc || "Observation"} — ${item.observation_id}`;
    if (state.outcomeLineageStatus !== "ready") {
      option.textContent += " — Récemment confirmée / supersession inconnue";
    } else if (history.replacements.has(item.observation_id)) {
      const replacementId = history.replacements.get(item.observation_id);
      const replacement = state.allObservationsForDecision.find(item => item.observation_id === replacementId);
      option.textContent += ` — Historique / remplacée par ${replacementId} (contexte ${replacement.execution_id ?? "decision-only"})`;
    } else if (activeCount > 1) option.textContent += " — Plusieurs observations actives";
    if (state.outcomeLineageStatus === "ready" && !history.coherent) option.textContent += " — Chaîne de corrections incohérente";
    if (option.dataset) {
      option.dataset.proText = option.textContent;
      let simpleText = savedObservationTime(item.observed_at_utc, state.fieldObservationDraftContext?.timezone);
      if (state.outcomeLineageStatus !== "ready") simpleText += " — Vérification en cours, comparaison bloquée";
      else if (history.replacements.has(item.observation_id)) simpleText += " — Historique / observation remplacée";
      else if (activeCount > 1) simpleText += " — Plusieurs observations actives";
      if (state.outcomeLineageStatus === "ready" && !history.coherent) simpleText += " — Chaîne de corrections incohérente";
      option.dataset.simpleText = simpleText;
      if (document.documentElement?.dataset.uiMode !== "pro") option.textContent = simpleText;
    }
    select.appendChild(option);
  }
  select.value = state.outcomeObservationId || "";
  document.querySelector("#outcome-compare").disabled = !state.outcomeObservationId || !outcomeCanCreate(state.outcomeObservationId);
}

async function loadSavedFieldObservations(context) {
  context = Object.freeze({decision_id: context.decision_id, execution_id: context.execution_id ?? null});
  const sameContext = state.outcomeContext?.decision_id === context.decision_id
    && state.outcomeContext?.execution_id === context.execution_id;
  if (!sameContext) state.outcomeManualObservationId = null;
  state.outcomeContext = context;
  state.outcomeToken = (state.outcomeToken || 0) + 1;
  const generation = state.outcomeLineageGeneration = (state.outcomeLineageGeneration || 0) + 1;
  const current = () => state.outcomeLineageGeneration === generation
    && state.outcomeContext?.decision_id === context.decision_id
    && state.outcomeContext?.execution_id === context.execution_id;
  state.outcomeLineageStatus = "pending";
  state.outcomeLineageConfirmations = [];
  state.allObservationsForDecision = [];
  state.visibleObservationsForContext = [];
  state.outcomeObservationId = null;
  renderSavedFieldObservations();
  clearOutcomePresentation();
  document.querySelector("#outcome-result").textContent = "Lecture des observations enregistrées…";
  // The decision endpoint includes parents and corrections across execution contexts.
  const url = `/v1/decisions/${encodeURIComponent(context.decision_id)}/field-observations`;
  try {
    const observations = await fieldObservationNetworkRequest(url, {}, async response => {
      if (!response.ok) throw await sessionHttpError(response);
      return response.json();
    });
    if (!current()) return;
    if (!Array.isArray(observations)) throw new Error("invalid_observation_list");
    // Server records take precedence; confirmations supplement by UUID, never replace the list.
    const canonical = observations.filter(item => item && item.decision_id === context.decision_id);
    const byId = new Map(canonical.map(item => [item.observation_id, item]));
    const supplements = [];
    let confirmationsValidated = true;
    for (const item of state.outcomeLineageConfirmations || []) {
      if (outcomeContextMatches(item, context) && !byId.has(item.observation_id)) {
        byId.set(item.observation_id, item);
        supplements.push(item);
        confirmationsValidated = false;
      }
    }
    state.allObservationsForDecision = [...canonical, ...supplements];
    state.outcomeLineageStatus = confirmationsValidated ? "ready" : "error";
    state.outcomeToken = (state.outcomeToken || 0) + 1;
    state.visibleObservationsForContext = state.allObservationsForDecision.filter(item => item && outcomeContextMatches(item, context));
    selectDefaultOutcomeObservation();
    renderSavedFieldObservations();
    clearOutcomePresentation();
    document.querySelector("#outcome-result").textContent = !confirmationsValidated
      ? "Confirmation absente de la lecture canonique. Supersession inconnue : création bloquée. Rouvrez cet éditeur pour réessayer."
      : state.visibleObservationsForContext.length
      ? "Observations confirmées par le serveur. Choisissez une observation pour consulter ou comparer."
      : "Aucune observation enregistrée dans ce contexte.";
  } catch (_error) {
    if (!current()) return;
    state.outcomeLineageStatus = "error";
    renderSavedFieldObservations();
    clearOutcomePresentation();
    document.querySelector("#outcome-result").textContent = "Lecture canonique indisponible. Supersession inconnue : création bloquée. Rouvrez cet éditeur pour réessayer.";
  }
}

async function reopenRecentFieldObservations() {
  let context;
  try { context = JSON.parse(localStorage.getItem("astropilot.recent-observation-context.v1")); }
  catch (_error) { context = null; }
  const message = document.querySelector("#recent-observations-message");
  if (typeof context?.decision_id !== "string" || !context.decision_id) {
    message.textContent = "Aucune observation enregistrée récemment.";
    message.hidden = false;
    return;
  }
  message.hidden = true;
  if (state.observationBusy) return;
  invalidateFieldObservationOperation();
  state.fieldObservationDraftContext = Object.freeze(context);
  state.fieldObservationContextInvalid = true;
  setFieldObservationEditorDisabled(true);
  observationMessage("Consultation des observations enregistrées. Pour un nouveau relevé, rouvrez l’éditeur depuis une décision ou une mission.");
  ui.observation.showModal();
  await loadSavedFieldObservations(context);
}

const OUTCOME_REASON_TEXT = {
  decision_forecast_evidence_missing: "Prévision liée à la décision absente.",
  decision_forecast_evidence_invalid: "Prévision liée à la décision non exploitable.",
  decision_forecast_evidence_empty: "Prévision liée à la décision sans mesure disponible.",
  legacy_lineage_incomplete: "Lien avec la décision incomplet.",
  observation_time_uncertain: "Heure observée incertaine.",
  observation_location_uncertain: "Lieu observé incertain.",
  no_supported_observed_variables: "Aucune variable observée prise en charge.",
  observed_cloud_unknown: "Catégorie de nuages inconnue.",
  forecast_variable_unavailable: "Prévision absente pour cette variable.",
  ambiguous_nearest_forecast: "Plusieurs prévisions également proches dans le temps.",
  forecast_outside_temporal_tolerance: "Prévision trop éloignée de l’heure observée.",
};

function renderOutcomeEvaluation(evaluation, warnings = []) {
  // Presentation only: keep the canonical evaluation and its precision intact.
  const numberFormat = new Intl.NumberFormat("fr-CH", {maximumFractionDigits: 2});
  const displayNumber = value => {
    if (!Number.isFinite(value)) return "Non disponible";
    const rounded = Number(value.toFixed(2));
    return numberFormat.format(Object.is(rounded, -0) ? 0 : rounded);
  };
  const simpleNumericLine = (item, name) => {
    const unit = item.variable === "relative_humidity_percent"
      ? (Number(item.absolute_error.toFixed(2)) === 1 ? "point de pourcentage" : "points de pourcentage") : item.unit;
    const values = `prévu ${displayNumber(item.forecast)} ${item.unit}, relevé ${displayNumber(item.observed)} ${item.unit}`;
    if (item.signed_error === 0) return `${name} : valeur identique à la prévision (${values}).`;
    const magnitude = Number(item.absolute_error.toFixed(2)) === 0
      ? "moins de 0,01" : displayNumber(item.absolute_error);
    const higher = item.signed_error < 0; // Canonical convention: forecast minus observed.
    const direction = item.variable === "wind_speed_kmh"
      ? (higher ? "plus fort" : "plus faible")
      : (higher ? "plus élevée" : item.variable === "temperature_c" ? "plus basse" : "plus faible");
    return `${name} : ${magnitude} ${unit} ${direction} que prévu (${values}).`;
  };
  const labels = {temperature_c: "Température", relative_humidity_percent: "Humidité relative",
    wind_speed_kmh: "Vent", cloud_cover_percent: "Nuages"};
  const statuses = {comparable: "Comparable", partial: "Partiellement comparable", not_comparable: "Non comparable"};
  const cloud = {clear: "Ciel clair", few: "Peu de nuages", partly_cloudy: "Partiellement nuageux",
    mostly_cloudy: "Très nuageux", overcast: "Couvert", unknown: "Inconnu"};
  const knownStatus = Object.hasOwn(statuses, evaluation.status);
  // Build both wording variants from the complete message, including business warnings.
  const lines = [...warnings, knownStatus ? statuses[evaluation.status] : "Statut non reconnu"];
  const technicalLines = [`Observation enregistrée : ${evaluation.observation_id}`];
  const comparableLines = [];
  const reasonText = reason => Object.hasOwn(OUTCOME_REASON_TEXT, reason.code) ? OUTCOME_REASON_TEXT[reason.code] : "Raison non reconnue.";
  for (const item of knownStatus ? evaluation.results : []) {
    const name = labels[item.variable] || "Variable";
    if (item.status !== "comparable") {
      lines.push(`${name} : non comparable. ${item.reasons.map(reasonText).join(" ")}`);
      comparableLines.push(`${name} : comparaison indisponible.`);
    } else if (item.variable === "cloud_cover_percent") {
      const line = `${name} : Prévu ${cloud[item.forecast] || item.forecast}, Observé ${cloud[item.observed] || item.observed} — ${item.outcome === "match" ? "catégories identiques" : "catégories différentes"}.`;
      lines.push(line);
      comparableLines.push(item.outcome === "match"
        ? `${name} : ${String(cloud[item.forecast] || item.forecast).toLocaleLowerCase("fr")} prévu et observé.`
        : `${name} : ${String(cloud[item.forecast] || item.forecast).toLocaleLowerCase("fr")} prévu, ${String(cloud[item.observed] || item.observed).toLocaleLowerCase("fr")} observé.`);
    } else {
      const errorUnit = item.variable === "relative_humidity_percent" ? "points de pourcentage" : item.unit;
      const line = `${name} : Prévu ${displayNumber(item.forecast)} ${item.unit}, Observé ${displayNumber(item.observed)} ${item.unit} ; erreur signée (prévision − observation) ${displayNumber(item.signed_error)} ${errorUnit} ; erreur absolue ${displayNumber(item.absolute_error)} ${errorUnit}.`;
      lines.push(line); comparableLines.push(simpleNumericLine(item, name));
    }
  }
  lines.push(...evaluation.reasons.map(reasonText));
  if (evaluation.assessment && knownStatus) {
    const sufficiency = {sufficient: "suffisants", partial: "partiels", insufficient_evidence: "insuffisants"};
    lines.push(Object.hasOwn(sufficiency, evaluation.assessment.status)
      ? `Suffisance des éléments comparables : ${sufficiency[evaluation.assessment.status]}. Ce statut ne mesure pas la qualité globale de la prévision.`
      : "Statut non reconnu");
  }
  technicalLines.push("", "Traçabilité de la prévision");
  const unavailable = "Non disponible";
  const timezone = state.fieldObservationDraftContext?.timezone || null;
  const dateText = (value, compact = false) => {
    if (!value || !Number.isFinite(Date.parse(value))) return unavailable;
    const utc = new Date(value).toISOString();
    try {
      if (!timezone) return utc;
      const format = compact
        ? {timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZoneName: "shortOffset"}
        : {timeZone: timezone, dateStyle: "short", timeStyle: "short"};
      const local = new NightMeritTime.DateTimeFormat("fr-CH", format).format(new Date(value));
      return compact ? local : `${local} (${timezone}) · ${utc}`;
    } catch (_) { return utc; }
  };
  for (const item of knownStatus ? evaluation.results : []) {
    const point = item.forecast_point;
    if (!point) continue;
    const offset = point.temporal_offset_minutes;
    technicalLines.push(`${labels[item.variable] || "Variable"} · point météo : ${dateText(point.selected_forecast_for_utc)} ; écart (point − observation) : ${Number.isFinite(offset) ? `${offset > 0 ? "+" : ""}${offset} min` : unavailable}.`);
    if (point.requested_location || point.grid_location) {
      const coordinates = value => value ? `${value.latitude}, ${value.longitude}` : unavailable;
      technicalLines.push(`Coordonnées demandées : ${coordinates(point.requested_location)} · grille : ${coordinates(point.grid_location)} · altitude grille : ${point.grid_location?.altitude_m == null ? unavailable : `${point.grid_location.altitude_m} m`}.`);
    }
    technicalLines.push(`Récupération : ${dateText(point.retrieved_at_utc ?? evaluation.weather_traceability?.retrieved_at_utc)} · provider : ${point.provider_id || evaluation.weather_traceability?.provider_id || unavailable} · Modèle météo précis : ${point.model_id || evaluation.weather_traceability?.model_id || "non renseigné dans les données enregistrées"}.`);
  }
  const coords = value => value ? `${value.latitude}, ${value.longitude}` : unavailable;
  const trace = evaluation.weather_traceability;
  const perVariableCoordinates = (knownStatus ? evaluation.results : []).some(item =>
    item.forecast_point && (item.forecast_point.requested_location
      || item.forecast_point.grid_location));
  if (!(perVariableCoordinates && trace?.requested_location == null && trace?.grid_location == null)) {
    technicalLines.push(`Coordonnées demandées : ${coords(trace?.requested_location)} · grille : ${coords(trace?.grid_location)} · altitude grille : ${trace?.grid_location?.altitude_m == null ? unavailable : `${trace.grid_location.altitude_m} m`}.`);
  }
  const resultElement = document.querySelector("#outcome-result");
  resultElement.textContent = lines.join("\n");
  if (resultElement.dataset) {
    resultElement.dataset.comparisonState = "shown";
    resultElement.dataset.proText = resultElement.textContent;
    const simpleLines = [...warnings, knownStatus ? statuses[evaluation.status] : "Statut non reconnu"];
    if (knownStatus) {
      simpleLines.push("Votre observation est enregistrée.");
      // Use the selected, server-confirmed observation, never the editable clock.
      const observation = state.visibleObservationsForContext?.find(item =>
        item.observation_id === evaluation.observation_id);
      if (observation?.observed_at_utc) simpleLines.push(`Heure du relevé : ${dateText(observation.observed_at_utc, true)}.`);
      const forecastTimes = new Map();
      for (const item of evaluation.results) {
        const time = item.forecast_point?.selected_forecast_for_utc;
        if (item.status !== "comparable" || !time || !Number.isFinite(Date.parse(time))) continue;
        const instant = new Date(time).toISOString();
        if (!forecastTimes.has(instant)) forecastTimes.set(instant, []);
        forecastTimes.get(instant).push(labels[item.variable] || "Variable");
      }
      for (const [time, variables] of forecastTimes) simpleLines.push(`Prévision utilisée (${variables.join(", ")}) : ${dateText(time, true)}.`);
      simpleLines.push(...comparableLines);
      // Only describe conditions actually present on this confirmed observation.
      const extraLabels = {temperature_c: "Température", relative_humidity_percent: "Humidité",
        wind_speed_kmh: "Vent", cloud_state: "Nuages", seeing: "Seeing", transparency: "Transparence",
        surface_condition: "État de la surface", moon_halo: "Halo lunaire",
        wind_strength: "Vent ressenti", wind_impact: "Effet du vent sur la prise de vue"};
      const evaluated = new Set(evaluation.results.map(item =>
        item.variable === "cloud_cover_percent" ? "cloud_state" : item.variable));
      const notCompared = Object.entries(extraLabels).filter(([key]) => {
        const value = observation?.conditions?.[key];
        return value !== null && value !== undefined && value !== "" && value !== "unknown" && !evaluated.has(key);
      }).map(([, label]) => label);
      if (notCompared.length) simpleLines.push(`Conditions renseignées mais non comparées ici : ${notCompared.join(", ")}.`);

      const reasons = new Map();
      for (const item of evaluation.results) {
        for (const reason of item.reasons) {
          if (!reasons.has(reason.code)) reasons.set(reason.code, new Set());
          reasons.get(reason.code).add(labels[item.variable] || "Variable");
        }
      }
      for (const reason of evaluation.reasons) {
        if (!reasons.has(reason.code)) reasons.set(reason.code, new Set());
      }
      for (const [code, variables] of reasons) {
        if (code === "forecast_outside_temporal_tolerance") {
          simpleLines.push(evaluation.status === "partial"
            ? "Certaines conditions ne peuvent pas être comparées : la prévision disponible est trop éloignée de l’heure de votre relevé."
            : "La prévision disponible est trop éloignée de l’heure de votre relevé pour permettre une comparaison fiable.");
          if (evaluation.status !== "partial") simpleLines.push("L’heure de la prévision rejetée n’est pas disponible dans cette comparaison.");
          simpleLines.push("Conservez l’heure réelle de votre observation. Ce résultat ne dit pas si la prévision était juste ou fausse.");
        } else {
          simpleLines.push(`${variables.size ? [...variables].join(", ") + " : " : ""}${reasonText({code})}`);
        }
      }
      if (evaluation.assessment) simpleLines.push(lines[lines.length - 1]);
    }
    resultElement.dataset.simpleText = simpleLines.join("\n")
      .replaceAll("erreur signée (prévision − observation)", "Écart (prévu − observé)")
      .replaceAll("erreur absolue", "écart sans tenir compte du signe")
      .replaceAll("Suffisance des éléments comparables", "Conditions pouvant être comparées");
    if (document.documentElement?.dataset.uiMode !== "pro") resultElement.textContent = resultElement.dataset.simpleText;
  }
  const traceElement = document.querySelector("#outcome-trace");
  if (traceElement) traceElement.textContent = technicalLines.join("\n");
}

function validateOutcomeProjection(value, target, method) {
  const object = item => item !== null && typeof item === "object" && !Array.isArray(item);
  const text = item => typeof item === "string" && item.length > 0;
  const date = item => text(item) && Number.isFinite(Date.parse(item));
  const variables = ["temperature_c", "relative_humidity_percent", "wind_speed_kmh", "cloud_cover_percent"];
  const reasons = items => Array.isArray(items) && items.every(item => object(item) && text(item.code)
    && (item.variable === null || variables.includes(item.variable)));
  const clouds = ["clear", "few", "partly_cloudy", "mostly_cloudy", "overcast", "unknown"];
  const valid = object(value) && value.observation_id === target.observation_id && text(value.evaluation_id)
    && value.version === "outcome_evaluation.v1" && text(value.decision_id)
    && value.decision_id === target.decision_id && value.execution_id === target.execution_id
    && (value.execution_id === null || text(value.execution_id)) && text(value.comparison_id)
    && date(value.computed_at_utc) && text(value.status)
    && (method === "GET" ? !Object.hasOwn(value, "created") : typeof value.created === "boolean")
    && reasons(value.reasons) && Array.isArray(value.results)
    && new Set(value.results.map(item => item?.variable)).size === value.results.length
    && value.results.every(item => object(item) && variables.includes(item.variable)
      && ["comparable", "not_comparable"].includes(item.status) && text(item.unit) && reasons(item.reasons)
      && (item.status !== "comparable" || (item.variable === "cloud_cover_percent"
        ? clouds.includes(item.forecast) && clouds.includes(item.observed) && ["match", "mismatch"].includes(item.outcome)
        : [item.forecast, item.observed, item.signed_error, item.absolute_error].every(Number.isFinite)
          && item.absolute_error >= 0)))
    && (value.assessment === null || object(value.assessment) && text(value.assessment.id)
      && text(value.assessment.status) && date(value.assessment.assessed_at))
    && (value.evidence_reference === null || object(value.evidence_reference)
      && text(value.evidence_reference.id) && text(value.evidence_reference.source_type));
  if (!valid) {
    const error = new Error("outcome_projection_protocol_error");
    error.outcomeProtocolError = true;
    throw error;
  }
  return value;
}

async function consultOutcomeEvaluation(createIfMissing = false) {
  clearOutcomePresentation();
  const observationId = state.outcomeObservationId;
  if (!observationId) return;
  const observation = (state.visibleObservationsForContext || []).find(item => item.observation_id === observationId);
  if (!observation || !outcomeContextMatches(observation)) return;
  const target = Object.freeze({observation_id: observationId, decision_id: observation.decision_id,
    execution_id: observation.execution_id ?? null});
  const token = state.outcomeToken = (state.outcomeToken || 0) + 1;
  const current = () => state.outcomeToken === token && state.outcomeObservationId === observationId;
  const output = document.querySelector("#outcome-result");
  const url = `/v1/field-observations/${encodeURIComponent(observationId)}/outcome-evaluation`;
  const request = method => fieldObservationNetworkRequest(url, {method}, async response => {
    if (!response.ok) throw await sessionHttpError(response);
    let projection;
    try { projection = await response.json(); }
    catch (_error) {
      const error = new Error("outcome_projection_protocol_error");
      error.outcomeProtocolError = true;
      throw error;
    }
    return validateOutcomeProjection(projection, target, method);
  });
  const read = async () => {
    try { return {kind: "found", evaluation: await request("GET")}; }
    catch (error) {
      if (error.status === 404 && error.code === "outcome_evaluation_not_found") return {kind: "not_found"};
      throw error;
    }
  };
  output.textContent = "Lecture de la comparaison…";
  try {
    let result = await read();
    if (!current()) return;
    if (result.kind === "not_found" && createIfMissing && outcomeCanCreate(observationId)) {
      output.textContent = "Comparaison en cours…";
      try { result = {kind: "found", evaluation: await request("POST")}; }
      catch (error) {
        if (!current()) return;
        if (error.outcomeProtocolError || error.status && error.status < 500) throw error;
        // Lost response or timeout: only a canonical GET resolves uncertainty.
        result = await read();
        if (!current()) return;
        if (result.kind === "not_found") {
          output.textContent = "Comparaison non retrouvée. Cliquez à nouveau pour reprendre la même observation.";
          return;
        }
      }
    }
    if (!current()) return;
    if (result.kind === "found") {
      const warnings = state.outcomeLineageStatus !== "ready"
        ? ["Supersession inconnue : création bloquée."]
        : !outcomeCanCreate(observationId)
          ? ["Historique / remplacée (ou chaîne incohérente)."] : [];
      renderOutcomeEvaluation(result.evaluation, warnings);
    } else if (state.outcomeLineageStatus !== "ready") {
      output.textContent = "Supersession inconnue : création bloquée. Rouvrez cet éditeur pour réessayer la lecture canonique.";
    } else if (!outcomeCanCreate(observationId)) {
      output.textContent = "Observation remplacée ou chaîne de corrections incohérente : aucune nouvelle évaluation autorisée. La consultation historique reste disponible.";
    } else output.textContent = "Aucune comparaison enregistrée. Cliquez sur « Créer une comparaison si elle manque ».";
  } catch (_error) {
    if (!current()) return;
    if (_error.outcomeProtocolError) {
      output.textContent = "Erreur de protocole : projection Outcome invalide. L’observation reste enregistrée ; aucune nouvelle comparaison envoyée.";
      return;
    }
    if (_error.code === "field_observation_superseded") {
      output.textContent = "Observation remplacée : aucune nouvelle évaluation autorisée. La consultation historique reste disponible.";
      return;
    }
    output.textContent = "Comparaison indisponible. L’observation reste enregistrée. Vous pouvez réessayer la consultation ou la comparaison.";
  }
}

async function finishFieldObservationSubmission(key, submittedSnapshot, message, operation = null) {
  if (operation && !fieldObservationOperationCurrent(operation)) return false;
  const lock = state.fieldObservationLock?.key === key ? state.fieldObservationLock : null;
  if (!lock || (operation && lock.generation !== operation.lockGeneration)) return false;
  rememberConfirmedFieldObservation(lock.pending.payload);
  if (operation) operation.results.network_result = "confirmed";
  const result = await withFieldObservationWebLock(() => {
    if (operation && !fieldObservationOperationCurrent(operation)) return false;
    if (!clearFieldObservationLockUnlocked(lock)) return false;
    return rebuildPendingFieldObservationInventoryUnlocked();
  }, operation);
  if (result.recovery_cleanup_result === "pending") return false;
  const removed = result.executed && result.value === true;
  if (operation) operation.results.recovery_cleanup_result = removed ? "complete" : "pending";
  if (fieldObservationSnapshot() === submittedSnapshot) resetFieldObservationForm();
  else message += " Vos modifications en cours sont conservées.";
  if (!removed) message += " Le brouillon local n’a pas pu être nettoyé.";
  observationMessage(message, {success: removed});
  return removed;
}

async function transitionFieldObservationLockStatus(lock, status, operation = null) {
  const result = await withFieldObservationWebLock(() => {
    if (operation && !fieldObservationOperationCurrent(operation)) return false;
    return writeFieldObservationLockUnlocked({...storedFieldObservationLockValue(lock), status}, lock);
  }, operation);
  return result.executed && result.value === true;
}

function validatedFieldObservationPublicationLockUnlocked(expectedLock) {
  const persisted = persistedFieldObservationLock();
  if (!persisted.available || !sameFieldObservationLock(persisted.lock, expectedLock)
      || persisted.raw !== JSON.stringify(storedFieldObservationLockValue(expectedLock))) return null;
  let pendingRaw;
  try { pendingRaw = localStorage.getItem(expectedLock.key); } catch (_error) { return null; }
  if (pendingRaw !== JSON.stringify(expectedLock.pending)) return null;
  const inventory = pendingFieldObservationInventory();
  if (!inventory.available || inventory.corruptions.length > 0 || inventory.migrations.length > 0
      || inventory.entries.length !== 1
      || inventory.entries[0].key !== expectedLock.key
      || JSON.stringify(inventory.entries[0].pending) !== JSON.stringify(expectedLock.pending)
      || expectedLock.generation !== fieldObservationLockGeneration(expectedLock.pending)) return null;
  adoptFieldObservationLock(persisted.lock);
  return persisted.lock;
}

function finishFieldObservationSubmissionUnlocked(lock, submittedSnapshot, message, operation) {
  rememberConfirmedFieldObservation(lock.pending.payload);
  if (operation) operation.results.network_result = "confirmed";
  const removed = clearFieldObservationLockUnlocked(lock)
    && rebuildPendingFieldObservationInventoryUnlocked();
  if (fieldObservationSnapshot() === submittedSnapshot) resetFieldObservationForm();
  else message += " Vos modifications en cours sont conservées.";
  if (!removed) message += " Le brouillon local n’a pas pu être nettoyé.";
  observationMessage(message, {error: !removed, success: removed});
  return removed;
}

async function publishFieldObservationUnlocked(lock, key, payload, submittedSnapshot, reusingPending, operation) {
  const signal = operation.abortController?.signal;
  const canonicalLock = validatedFieldObservationPublicationLockUnlocked(lock);
  if (!canonicalLock || !fieldObservationOperationCurrent(operation)) {
    observationMessage("Publication annulée : le verrou global ou le brouillon persistant a changé. Aucun POST n’a été envoyé.", {error: true});
    return false;
  }
  try {
    if (reusingPending) {
      const stored = await storedFieldObservation(payload.observation_id, operation, signal);
      if (stored) {
        if (!storedObservationMatchesPayload(stored, payload)) throw observationConflictError();
        return finishFieldObservationSubmissionUnlocked(
          canonicalLock, submittedSnapshot, "Observation déjà enregistrée — aucune duplication.", operation,
        );
      }
    }
    if (!fieldObservationOperationCurrent(operation)) throw staleFieldObservationOperationError();
    const response = await fieldObservationNetworkRequest("/v1/field-observations", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal,
    }, async (response) => {
      if (!response.ok) throw await sessionHttpError(response);
      return response;
    });
    if (!fieldObservationOperationCurrent(operation)) throw staleFieldObservationOperationError();
    return finishFieldObservationSubmissionUnlocked(canonicalLock, submittedSnapshot, response.status === 201
      ? "Observation enregistrée." : "Observation déjà enregistrée — aucune duplication.", operation);
  } catch (error) {
    if (error?.staleFieldObservationOperation || !fieldObservationOperationCurrent(operation)) return false;
    if (error?.networkTimeout) {
      observationMessage("Réseau trop lent / statut incertain. Réessayez pour réconcilier l’UUID d’origine ; le brouillon reste conservé.", {error: true});
      return false;
    }
    if (!error?.status) {
      try {
        const stored = await storedFieldObservation(payload.observation_id, operation, signal);
        if (stored) {
          if (!storedObservationMatchesPayload(stored, payload)) throw observationConflictError();
          return finishFieldObservationSubmissionUnlocked(
            canonicalLock, submittedSnapshot,
            "Observation enregistrée. La confirmation réseau avait été interrompue.", operation,
          );
        }
      } catch (lookupError) {
        if (lookupError?.staleFieldObservationOperation || !fieldObservationOperationCurrent(operation)) return false;
        if (lookupError?.status === 409 || lookupError?.networkTimeout) error = lookupError;
      }
    }
    if (error?.status === 404) {
      state.invalidFieldObservationContextKey = key;
      state.fieldObservationContextInvalid = true;
      writeFieldObservationLockUnlocked({...storedFieldObservationLockValue(canonicalLock), status: "invalid"}, canonicalLock);
    } else if (error?.status === 409) {
      writeFieldObservationLockUnlocked({...storedFieldObservationLockValue(canonicalLock), status: "conflict"}, canonicalLock);
    } else if (error?.status >= 400 && error.status < 500) {
      if (!(clearFieldObservationLockUnlocked(canonicalLock)
          && rebuildPendingFieldObservationInventoryUnlocked())) blockUnreadablePendingObservation(key);
    }
    const validationMessage = ["recorded_at_precedes_observed_at", "observed_at_in_future"].includes(error?.code)
      ? "L’heure observée est dans le futur par rapport à l’enregistrement. Vérifiez la date, l’heure et le fuseau du site."
      : ["invalid_observed_at_utc", "invalid_recorded_at_utc"].includes(error?.code)
        ? "L’horodatage est invalide. Vérifiez la date, l’heure et le fuseau du site."
        : "Certaines valeurs sont invalides. Vérifiez l’heure observée et les détails saisis.";
    const messages = {
      404: "La décision ou la session liée à ce relevé est introuvable ou périmée. Le formulaire et son UUID sont conservés ; utilisez « Actualiser le contexte ».",
      409: fieldObservationConflictMessage(), 422: validationMessage,
      503: "Enregistrement momentanément indisponible. Vous pouvez réessayer sans créer de doublon.",
    };
    observationMessage((error?.networkTimeout ? "Réseau trop lent / statut incertain. Réessayez pour réconcilier l’UUID d’origine." : messages[error?.status])
      || "Confirmation impossible. Réessayez : la même observation sera reprise sans doublon.", {error: true});
    return false;
  }
}

async function submitFieldObservation(event) {
  event.preventDefault();
  if (state.observationBusy) return;
  if (historicalTimeNeedsConfirmation()) {
    observationMessage("L’heure a changé. Confirmez explicitement la décision associée avant d’enregistrer.", {error: true});
    renderRecentDecisions();
    return;
  }
  const context = state.fieldObservationDraftContext;
  const pageLock = state.fieldObservationLock;
  if (pageLock?.status === "invalid") {
    updateFieldObservationSubmitState();
    observationMessage(fieldObservationLockMessage(pageLock), { error: true });
    return;
  }
  if (state.fieldObservationContextInvalid
      || !sameFieldObservationContext(context, activeObservationContext())) {
    observationMessage("Le contexte du relevé a changé. Fermez cet éditeur puis rouvrez-le depuis la décision ou la mission voulue.", { error: true });
    return;
  }
  const decisionId = context?.decision_id;
  if (!decisionId) {
    observationMessage("La décision liée à cette mission est indisponible.", { error: true });
    return;
  }
  const executionId = context.execution_id || null;
  const key = pendingObservationKey(decisionId, executionId);
  if (state.invalidFieldObservationContextKey === key) {
    observationMessage("Ce contexte est périmé. Rechargez puis re-sélectionnez la mission et la session avant tout nouvel envoi.", { error: true });
    return;
  }
  if (pageLock && (pageLock.status !== "pending" || pageLock.persistence_missing
      || pageLock.key !== key || !sameFieldObservationContext(pageLock.context, context))) {
    updateFieldObservationSubmitState();
    observationMessage(fieldObservationLockMessage(pageLock), { error: true });
    return;
  }
  if (unreadablePendingObservationBlocked(key)) {
    observationMessage(unreadablePendingObservationMessage(), { error: true });
    return;
  }
  const storedPending = pageLock?.key === key
    ? {available: true, value: pageLock.pending}
    : readPendingFieldObservation(key, context);
  if (!storedPending.available) {
    if (storedPending.reason === "corrupt") {
      blockUnreadablePendingObservation(key);
      observationMessage(unreadablePendingObservationMessage(), { error: true });
    } else {
      observationMessage("Le stockage local est indisponible. Envoi bloqué pour éviter un doublon après une coupure réseau.", { error: true });
    }
    return;
  }
  const pending = storedPending.value;
  const draft = fieldObservationDraft();
  if (!draft) {
    observationMessage("Renseignez au moins une observation terrain.", { error: true });
    return;
  }
  const submittedSnapshot = fieldObservationSnapshot(draft);
  const pendingSnapshot = pending?.snapshot;
  const reusingPending = Boolean(pending?.payload && pendingSnapshot === submittedSnapshot);
  if (pending?.payload && !reusingPending) {
    if (!state.fieldObservationLock) {
      adoptFieldObservationLock({
        version: FIELD_OBSERVATION_LOCK_VERSION,
        generation: fieldObservationLockGeneration(pending),
        status: "pending", key, pending, context: Object.freeze({...context}),
      });
    }
    updateFieldObservationSubmitState();
    observationMessage(
      "Vos modifications sont conservées séparément, mais l’observation précédente doit d’abord être réconciliée avec son UUID d’origine.",
      { error: true },
    );
    return;
  }
  const payloadErrorMessages = {
      invalid_local_datetime: "Indiquez une date et une heure d’observation valides.",
      timezone_unavailable: "La conversion du fuseau du site est indisponible sur cet appareil. Utilisez un navigateur compatible avant l’envoi.",
      unsupported_site_timezone: "Le fuseau du site configuré n’est pas reconnu. Corrigez la configuration du site.",
      nonexistent_local_datetime: "Cette heure locale n’existe pas dans le fuseau du site à cause du passage à l’heure d’été. Choisissez une autre heure.",
      ambiguous_local_datetime: "Cette heure locale est ambiguë dans le fuseau du site à cause du passage à l’heure d’hiver. Choisissez une heure non ambiguë.",
      observed_at_in_future: "L’heure observée ne peut pas être postérieure à l’heure d’enregistrement.",
  };
  let payload = pending?.payload || null;
  if (reusingPending && !state.fieldObservationLock) {
    const candidate = {
      version: FIELD_OBSERVATION_LOCK_VERSION,
      generation: fieldObservationLockGeneration(pending),
      status: "pending", key, pending, context: Object.freeze({...context}),
    };
    const acquisitionOperation = beginFieldObservationOperation("restore", null);
    const acquisition = await withFieldObservationWebLock(
      () => acquireFieldObservationLockUnlocked(candidate),
      acquisitionOperation,
    );
    if (activeFieldObservationOperation?.token !== acquisitionOperation.token
        || !acquisition.executed || acquisition.value !== true) {
      finishFieldObservationOperation(acquisitionOperation);
      adoptFieldObservationLock(candidate);
      observationMessage("L’observation existante est restaurée en lecture seule, mais Web Locks est requis pour la modifier ou publier.", {error: true});
      updateFieldObservationSubmitState();
      return;
    }
    finishFieldObservationOperation(acquisitionOperation);
  }
  if (!state.fieldObservationLock) {
    const acquisitionOperation = beginFieldObservationOperation("acquire", null);
    const acquisition = await withFieldObservationWebLock(() => {
      if (activeFieldObservationOperation?.token !== acquisitionOperation.token) return null;
      const inventory = pendingFieldObservationInventory();
      if (!inventory.available || inventory.entries.length > 0 || inventory.corruptions.length > 0) {
        rebuildPendingFieldObservationInventoryUnlocked();
        return null;
      }
      if (state.fieldObservationLock) return null;
      // Reserve capacity before UUID allocation or any localStorage mutation.
      const sequence = fieldObservationRecoveryJournal.epoch + 1;
      if (!Number.isSafeInteger(sequence)) throw new Error("recovery_quota");
      const previewPayload = buildFieldObservationPayload(draft, new Date().toISOString(), "00000000-0000-0000-0000-000000000000");
      const previewPending = {version: PENDING_FIELD_OBSERVATION_VERSION, payload: previewPayload,
        snapshot: submittedSnapshot, observed_at_local: draft.observed_at_local, timezone: draft.timezone,
        recovery_sequence: sequence};
      const previewEntry = {key, pending: previewPending, context, origin: "pending_storage",
        generation: fieldObservationLockGeneration(previewPending), created_at: new Date().toISOString(), updated_at: new Date().toISOString()};
      previewEntry.entry_id = fieldObservationEntryId(previewEntry);
      if (JSON.stringify({...fieldObservationRecoveryJournal,
          entries: [...fieldObservationRecoveryJournal.entries, previewEntry]}).length + 4096 > 512 * 1024) throw new Error("recovery_quota");
      const acquiredPayload = buildFieldObservationPayload(draft);
      const envelope = {
        version: PENDING_FIELD_OBSERVATION_VERSION,
        payload: acquiredPayload,
        recovery_sequence: sequence,
        snapshot: submittedSnapshot,
        observed_at_local: draft.observed_at_local,
        timezone: draft.timezone,
      };
      const candidate = {
        version: FIELD_OBSERVATION_LOCK_VERSION,
        generation: fieldObservationLockGeneration(envelope),
        status: "pending", key, pending: envelope, context: Object.freeze({...context}),
      };
      return acquireFieldObservationLockUnlocked(candidate) ? {candidate, payload: acquiredPayload} : null;
    }, acquisitionOperation);
    const acquired = acquisition.executed ? acquisition.value : null;
    if (activeFieldObservationOperation?.token !== acquisitionOperation.token
        || !acquired || !sameFieldObservationLock(state.fieldObservationLock, acquired.candidate)) {
      finishFieldObservationOperation(acquisitionOperation);
      const validationMessage = payloadErrorMessages[acquisition.error?.message];
      observationMessage(validationMessage
        || (acquisition.reason?.startsWith("recovery_") ? `Journal de récupération bloqué : ${acquisition.reason}. Aucun UUID ni POST créé.` : null)
        || "Envoi bloqué : Web Locks est indisponible ou a refusé la demande. Aucun UUID ni POST n’a été créé ; utilisez un navigateur compatible pour une nouvelle observation.",
      { error: true });
      updateFieldObservationSubmitState();
      return;
    }
    payload = acquired.payload;
    finishFieldObservationOperation(acquisitionOperation);
  }
  const operation = beginFieldObservationOperation("submit", state.fieldObservationLock);
  observationMessage("Enregistrement en cours…");
  try {
    // The network phase intentionally stays under the origin-wide Web Lock. This makes
    // retry, POST, terminal persistence and abandon one serial critical section.
    const publication = await withFieldObservationWebLock(
      () => publishFieldObservationUnlocked(
        state.fieldObservationLock, key, payload, submittedSnapshot, reusingPending, operation,
      ),
      operation,
    );
    if (!publication.executed && activeFieldObservationOperation?.token === operation.token) {
      observationMessage(publication.reason?.startsWith("recovery_")
        ? `Journal de récupération bloqué : ${publication.reason}. Aucun POST envoyé.`
        : "Envoi bloqué : Web Locks est indisponible, refusé ou interrompu. Aucun POST n’a été envoyé.", {error: true});
    }
  } finally {
    finishFieldObservationOperation(operation);
  }
}

async function reconcileFieldObservationLock() {
  const lock = state.fieldObservationLock;
  if (!lock?.pending?.payload || state.observationBusy) return;
  const operation = beginFieldObservationOperation("reconcile", lock);
  observationMessage("Réconciliation de l’UUID d’origine en cours…");
  try {
    const stored = await storedFieldObservation(lock.pending.payload.observation_id, operation);
    if (!stored) {
      observationMessage(
        "L’UUID d’origine n’est pas encore présent côté serveur. Le verrou reste actif ; vous pouvez réessayer la réconciliation ou abandonner explicitement.",
        { error: true },
      );
      return;
    }
    if (!storedObservationMatchesPayload(stored, lock.pending.payload)) {
      if (!fieldObservationOperationCurrent(operation)) return;
      await transitionFieldObservationLockStatus(lock, "conflict", operation);
      observationMessage("L’UUID d’origine existe avec un contenu différent. Le conflit reste bloqué.", { error: true });
      return;
    }
    await finishFieldObservationSubmission(
      lock.key, lock.pending.snapshot,
      "Observation d’origine retrouvée et réconciliée — aucun doublon créé.",
      operation,
    );
  } catch (error) {
    if (error?.staleFieldObservationOperation || !fieldObservationOperationCurrent(operation)) return;
    observationMessage("La réconciliation canonique a échoué. Le verrou et l’UUID d’origine restent conservés.", { error: true });
  } finally {
    finishFieldObservationOperation(operation);
  }
}

async function canonicalFieldObservationContextAvailable(context, operation = null) {
  // Preview only: no setter, navigation, or temporary editor context changes.
  const execution = context.execution_id;
  const mission = context.source === "mission" && !context.historical;
  const url = execution ? `/v1/executions/${encodeURIComponent(execution)}/session`
    : mission ? "/v1/accepted-mission/current" : `/v1/decisions/${encodeURIComponent(context.decision_id)}/context`;
  const options = {signal: operation?.abortController?.signal};
  const canonical = await fieldObservationNetworkRequest(url, options, async response =>
    response.ok ? response.json() : null);
  if (operation && !fieldObservationOperationCurrent(operation)) throw staleFieldObservationOperationError();
  if (execution) return canonical?.execution?.execution_id === execution
    && canonical?.mission?.decision_id === context.decision_id;
  if (mission) return canonical?.status === "accepted"
    && canonical?.decision_id === context.decision_id
    && (!context.mission_id || canonical?.mission_id === context.mission_id);
  return canonical?.decision_id === context.decision_id;
}

async function refreshInvalidFieldObservationContext() {
  const lock = state.fieldObservationLock;
  if (lock?.status !== "invalid" || state.observationBusy) return;
  const operation = beginFieldObservationOperation("refresh", lock);
  observationMessage("Actualisation du contexte canonique en cours…");
  try {
    const stored = await storedFieldObservation(lock.pending.payload.observation_id, operation);
    if (stored) {
      if (!storedObservationMatchesPayload(stored, lock.pending.payload)) {
        if (!fieldObservationOperationCurrent(operation)) return;
        await transitionFieldObservationLockStatus(lock, "conflict", operation);
        observationMessage("L’UUID d’origine existe avec un contenu divergent. Le conflit reste bloqué.", { error: true });
        return;
      }
      await finishFieldObservationSubmission(
        lock.key, lock.pending.snapshot,
        "Observation d’origine retrouvée pendant l’actualisation — aucun doublon créé.",
        operation,
      );
      return;
    }
    if (!await canonicalFieldObservationContextAvailable(lock.context, operation)) {
      if (!fieldObservationOperationCurrent(operation)) return;
      observationMessage("La décision ou la session d’origine reste absente. Le contexte demeure bloqué.", { error: true });
      return;
    }
    if (!fieldObservationOperationCurrent(operation)) return;
    const refreshed = await withFieldObservationWebLock(() => {
      if (!fieldObservationOperationCurrent(operation)
          || !sameFieldObservationContext(lock.context, activeObservationContext())) return false;
      if (!writeFieldObservationLockUnlocked({...storedFieldObservationLockValue(lock), status: "pending"}, lock)) return false;
      state.invalidFieldObservationContextKey = null;
      state.fieldObservationContextInvalid = false;
      return true;
    }, operation);
    if (!refreshed.executed || !refreshed.value || !fieldObservationOperationCurrent(operation)) return;
    observationMessage(
      "Le contexte canonique est de nouveau disponible. La prochaine tentative réutilisera strictement l’UUID et le contenu d’origine.",
    );
  } catch (error) {
    if (error?.staleFieldObservationOperation || !fieldObservationOperationCurrent(operation)) return;
    observationMessage(error?.networkTimeout
      ? "context_refresh_timeout : délai de 15 s dépassé. Le contexte et l’UUID restent conservés ; réessayez."
      : "L’actualisation canonique a échoué. Le contexte reste bloqué.", { error: true });
  } finally {
    finishFieldObservationOperation(operation);
  }
}

function fieldObservationEntryForId(entryId, lock = state.fieldObservationLock) {
  const entries = lock?.key ? [lock] : [...(lock?.entries || []), ...(lock?.corruptions || [])];
  return entries.find((entry) => fieldObservationEntryId(entry) === entryId) || null;
}

// Presence is checked per artifact, independently of the aggregate diagnostic status.
function memoryOnlyFieldObservationEntryUnlocked(entry, disk) {
  const id = fieldObservationEntryId(entry);
  const memory = fieldObservationArtifacts(state.fieldObservationLock);
  const siblings = [...memory.entries, ...memory.corruptions];
  if (!siblings.some(candidate => fieldObservationEntryId(candidate) === id)) return false;
  if (localStorage.getItem(entry.key) !== null) return false;
  const persisted = fieldObservationArtifacts(disk);
  return ![...persisted.entries, ...persisted.corruptions].some(candidate => candidate.key === entry.key);
}

function revalidatedFieldObservationEntryUnlocked(entry) {
  const inventory = pendingFieldObservationInventory();
  const disk = persistedInventoryFieldObservationLock(inventory);
  if (inventory.available && disk?.status !== "unreadable"
      && memoryOnlyFieldObservationEntryUnlocked(entry, disk)) {
    return fieldObservationEntryForId(fieldObservationEntryId(entry));
  }
  const exact = fieldObservationEntryForId(fieldObservationEntryId(entry), disk);
  if (!exact) adoptFieldObservationLock(inventoriedFieldObservationLock(inventory));
  return exact;
}

// After an explicit targeted resolution, retain every other global artifact.
function persistRemainingFieldObservationArtifactsUnlocked(persisted, entries, corruptions) {
  if (localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY) !== persisted.raw) return false;
  if (!entries.length && !corruptions.length) localStorage.removeItem(FIELD_OBSERVATION_LOCK_KEY);
  else {
    const lock = entries.length === 1 && !corruptions.length
      ? {...entries[0], version: FIELD_OBSERVATION_LOCK_VERSION,
        generation: entries[0].generation || fieldObservationLockGeneration(entries[0].pending),
        status: entries[0].status || "pending"}
      : {version: FIELD_OBSERVATION_LOCK_VERSION, generation: persisted.lock.generation,
        status: entries.length > 1 ? "multiple_pending" : "corrupt_pending", entries,
        ...(corruptions.length || entries.length <= 1 ? {corruptions} : {})};
    localStorage.setItem(FIELD_OBSERVATION_LOCK_KEY, JSON.stringify(storedFieldObservationLockValue(lock)));
  }
  return rebuildPendingFieldObservationInventoryUnlocked();
}

function removeFieldObservationEntryUnlocked(entry) {
  try {
    if (!revalidatedFieldObservationEntryUnlocked(entry)) return false;
    const disk = persistedInventoryFieldObservationLock(pendingFieldObservationInventory());
    if (memoryOnlyFieldObservationEntryUnlocked(entry, disk)) {
      forgetResolvedFieldObservationArtifact(entry);
      rebuildPendingFieldObservationInventoryUnlocked();
      return true;
    }
    if (entry.reason === "invalid_global_lock") {
      if (localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY) !== entry.raw) {
        adoptFieldObservationLock(inventoriedFieldObservationLock(pendingFieldObservationInventory()));
        return false;
      }
      localStorage.removeItem(FIELD_OBSERVATION_LOCK_KEY);
      forgetResolvedFieldObservationArtifact(entry);
      return rebuildPendingFieldObservationInventoryUnlocked();
    }
    const persisted = persistedFieldObservationLock();
    if (!persisted.available) return false;
    const currentRaw = localStorage.getItem(entry.key);
    const expectedRaw = entry.pending ? JSON.stringify(entry.pending) : entry.raw;
    if (entry.origin !== "global_lock" && currentRaw !== expectedRaw) return false;
    // A global artifact may have a divergent local sibling. Never remove that sibling.
    if (currentRaw === expectedRaw) localStorage.removeItem(entry.key);
    forgetResolvedFieldObservationArtifact(entry);
    if (!persisted.lock) return rebuildPendingFieldObservationInventoryUnlocked();
    const originals = persisted.lock.entries || [persisted.lock];
    const entries = originals.filter((candidate) => !entry.pending || !sameFieldObservationArtifact(candidate, entry));
    const corruptions = (persisted.lock.corruptions || []).filter((candidate) => entry.pending
      || !sameFieldObservationArtifact(candidate, entry));
    return persistRemainingFieldObservationArtifactsUnlocked(persisted, entries, corruptions);
  } catch (_error) { return false; }
}

function transitionFieldObservationEntryStatusUnlocked(entry, status) {
  if (!revalidatedFieldObservationEntryUnlocked(entry)) return false;
  const persisted = persistedFieldObservationLock();
  if (!persisted.available || !persisted.lock) return false;
  const originals = persisted.lock.entries || [persisted.lock];
  if (!originals.some((candidate) => sameFieldObservationArtifact(candidate, entry))) return false;
  const updated = persisted.lock.entries
    ? {...persisted.lock, entries: originals.map((candidate) => sameFieldObservationArtifact(candidate, entry)
      ? {...candidate, status} : candidate)}
    : {...persisted.lock, status};
  if (localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY) !== persisted.raw) return false;
  localStorage.setItem(FIELD_OBSERVATION_LOCK_KEY, JSON.stringify(storedFieldObservationLockValue(updated)));
  adoptFieldObservationLock(inventoriedFieldObservationLock(pendingFieldObservationInventory()));
  return true;
}

async function reconcileFieldObservationEntry(entryId) {
  if (state.observationBusy) return;
  const entry = fieldObservationEntryForId(entryId);
  if (!entry?.pending?.payload) { await restorePendingFieldObservationInventory(); return; }
  const operation = beginFieldObservationOperation("reconcile_entry", entry);
  observationMessage(`Réconciliation de ${entry.pending.payload.observation_id} en cours…`);
  try {
    const result = await withFieldObservationWebLock(async () => {
      if (!fieldObservationOperationCurrent(operation) || !revalidatedFieldObservationEntryUnlocked(entry)) return false;
      const stored = await storedFieldObservation(entry.pending.payload.observation_id, operation, operation.abortController?.signal);
      if (!stored) {
        observationMessage("L’UUID ciblé n’est pas encore présent côté serveur ; cette entrée reste bloquée.", {error: true});
        return null;
      }
      if (!storedObservationMatchesPayload(stored, entry.pending.payload)) {
        transitionFieldObservationEntryStatusUnlocked(entry, "conflict");
        observationMessage("L’UUID ciblé existe avec un contenu différent ; cette entrée reste bloquée.", {error: true});
        return null;
      }
      if (!fieldObservationOperationCurrent(operation)) return false;
      rememberConfirmedFieldObservation(stored);
      operation.results.network_result = "confirmed";
      return removeFieldObservationEntryUnlocked(entry);
    }, operation);
    if (result.recovery_cleanup_result === "pending" || (result.executed && result.value === null)) return;
    observationMessage(result.executed && result.value
      ? "Entrée ciblée réconciliée ; l’inventaire local a été reconstruit."
      : "L’artefact ciblé a changé ou Web Locks est indisponible ; réactualisez l’inventaire avant de réessayer.",
    {error: !result.executed || !result.value});
  } catch (error) {
    if (error?.staleFieldObservationOperation || !fieldObservationOperationCurrent(operation)) return;
    observationMessage("La réconciliation ciblée a échoué ; cette entrée reste intacte.", {error: true});
  } finally {
    finishFieldObservationOperation(operation);
  }
}

async function abandonFieldObservationEntry(entryId) {
  if (state.observationBusy) return;
  const entry = fieldObservationEntryForId(entryId);
  if (!entry) { await restorePendingFieldObservationInventory(); return; }
  if (typeof window !== "undefined" && typeof window.confirm === "function"
      && !window.confirm(`Abandonner uniquement l’observation ${entry.pending.payload.observation_id} (${entry.key}) ?`)) return;
  const operation = beginFieldObservationOperation("abandon_entry", entry);
  const result = await withFieldObservationWebLock(() => {
    if (!fieldObservationOperationCurrent(operation)) return false;
    return removeFieldObservationEntryUnlocked(entry);
  }, operation);
  finishFieldObservationOperation(operation);
  observationMessage(result.executed && result.value
    ? "Seule l’entrée ciblée a été abandonnée ; l’inventaire local a été reconstruit."
    : "L’artefact ciblé a changé ou Web Locks est indisponible ; aucune entrée n’a été supprimée.",
  {error: !result.executed || !result.value});
}

async function removeCorruptFieldObservationEntry(entryId) {
  if (state.observationBusy) return;
  const corruption = fieldObservationEntryForId(entryId);
  if (!corruption || corruption.pending) { await restorePendingFieldObservationInventory(); return; }
  if (typeof window !== "undefined" && typeof window.confirm === "function"
      && !window.confirm(corruption.reason === "invalid_global_lock"
        ? "Supprimer uniquement le verrou global illisible ? Les observations en attente seront conservées."
        : `Supprimer uniquement la clé locale corrompue ${corruption.key} ?`)) return;
  const operation = beginFieldObservationOperation("remove_corrupt", null);
  const result = await withFieldObservationWebLock(() => {
    if (!fieldObservationOperationCurrent(operation)) return false;
    return removeFieldObservationEntryUnlocked(corruption);
  }, operation);
  finishFieldObservationOperation(operation);
  observationMessage(result.executed && result.value
    ? "Clé corrompue ciblée supprimée ; les autres entrées sont conservées."
    : "L’artefact ciblé a changé ou Web Locks est indisponible ; aucune suppression autorisée.",
  {error: !result.executed || !result.value});
}

async function abandonFieldObservationLock() {
  if (state.observationBusy) return;
  const lock = state.fieldObservationLock;
  if (!lock) return;
  if (["multiple_pending", "corrupt_pending", "inconsistent_persistence", "migration_requires_web_locks", "migration_failed"].includes(lock.status)) {
    observationMessage("Choisissez l’action de l’entrée concernée ; aucune suppression globale n’est proposée.", {error: true});
    return;
  }
  if (typeof window !== "undefined" && typeof window.confirm === "function"
      && !window.confirm("Abandonner définitivement l’observation précédente et son UUID ?")) return;
  const key = lock.key;
  const operation = beginFieldObservationOperation("abandon", lock);
  const result = await withFieldObservationWebLock(() => {
    if (!fieldObservationOperationCurrent(operation)) return false;
    if (!clearFieldObservationLockUnlocked(lock)) return false;
    return rebuildPendingFieldObservationInventoryUnlocked();
  }, operation);
  const removed = result.executed && result.value === true;
  finishFieldObservationOperation(operation);
  if (state.invalidFieldObservationContextKey === key) state.invalidFieldObservationContextKey = null;
  if (sameFieldObservationContext(state.fieldObservationDraftContext, activeObservationContext())) {
    state.fieldObservationContextInvalid = false;
  }
  updateFieldObservationSubmitState();
  observationMessage(removed
    ? "Observation précédente abandonnée explicitement. Vous pouvez enregistrer la saisie actuelle."
    : "L’abandon est mémorisé pour cette page, mais le stockage local n’a pas pu être nettoyé.",
  { error: !removed });
}

function handleFieldObservationStorageEvent(event) {
  event = globalThis.NightMeritStorageEvent ? globalThis.NightMeritStorageEvent(event) : event;
  if (!event) return;
  const lock = state.fieldObservationLock;
  const watchedKeys = lock?.status === "multiple_pending"
    ? lock.entries.map((entry) => entry.key) : [lock?.key];
  // Filter unrelated preferences/signals before invalidating any business request.
  // A clear event still invalidates all local FieldObservation artifacts.
  if (event.key !== null && event.key !== FIELD_OBSERVATION_LOCK_KEY
      && !(typeof event.key === "string" && event.key.startsWith(FIELD_OBSERVATION_PENDING_PREFIX))
      && !(lock && watchedKeys.includes(event.key))) return;
  invalidateRecentDecisions();
  if (event.key === null) {
    invalidateFieldObservationOperation();
    adoptFieldObservationLock(inventoriedFieldObservationLock(pendingFieldObservationInventory()));
    updateFieldObservationSubmitState();
    if (document.querySelector("#field-observation-dialog").open) {
      observationMessage(fieldObservationLockMessage(state.fieldObservationLock), {error: true});
    }
    return;
  }
  if (event.key === FIELD_OBSERVATION_LOCK_KEY) {
    // Storage events are notifications, not authoritative snapshots: delayed or
    // reordered events must never restore an obsolete global artifact.
    try {
      if (localStorage.getItem(FIELD_OBSERVATION_LOCK_KEY) !== event.newValue) return;
    } catch (_error) { /* Inventory below fails closed on inaccessible storage. */ }
    const diagnostic = inventoriedFieldObservationLock(pendingFieldObservationInventory());
    if (diagnostic && JSON.stringify(diagnostic) === JSON.stringify(lock)) return;
    if (state.observationBusy) invalidateFieldObservationOperation();
    if (diagnostic) adoptFieldObservationLock(diagnostic);
    else if (lock) adoptFieldObservationLock({...lock, persistence_missing: true});
    else return;
  } else {
    if (typeof event.key === "string" && event.key.startsWith(FIELD_OBSERVATION_PENDING_PREFIX)) {
      if (state.observationBusy) invalidateFieldObservationOperation();
      const inventory = pendingFieldObservationInventory();
      const diagnostic = inventoriedFieldObservationLock(inventory);
      if (diagnostic) adoptFieldObservationLock(diagnostic);
      else if (inventory.available) adoptFieldObservationLock(null);
      restorePendingFieldObservationInventory();
      updateFieldObservationSubmitState();
      if (document.querySelector("#field-observation-dialog").open && state.fieldObservationLock) {
        observationMessage(fieldObservationLockMessage(state.fieldObservationLock), { error: true });
      }
      return;
    }
    if (!lock || !watchedKeys.includes(event.key)) return;
    const watchedEntry = lock.status === "multiple_pending"
      ? lock.entries.find((entry) => entry.key === event.key) : lock;
    const expectedPending = watchedEntry?.pending ? JSON.stringify(watchedEntry.pending) : null;
    if (event.newValue === expectedPending) return;
    if (state.observationBusy) invalidateFieldObservationOperation();
    adoptFieldObservationLock({...lock, persistence_missing: true});
  }
  updateFieldObservationSubmitState();
  if (document.querySelector("#field-observation-dialog").open) {
    observationMessage(fieldObservationLockMessage(state.fieldObservationLock), { error: true });
  }
}

async function handleFieldObservationPageShow(event) {
  if (!event.persisted) return;
  invalidateFieldObservationOperation();
  state.fieldObservationInventoryReady = false;
  updateFieldObservationSubmitState();
  await restorePendingFieldObservationInventory();
  if (document.querySelector("#field-observation-dialog").open && state.fieldObservationLock) {
    observationMessage(fieldObservationLockMessage(state.fieldObservationLock), {error: true});
  }
}

const PENDING_ACCEPTANCE_STORAGE_KEY = "astropilot.pendingAcceptance";
const PENDING_ACCEPTANCE_STORAGE_VERSION = 2;

const wizardStates = Object.freeze(["site", "equipment", "projects", "review"]);

// Both preparation paths read the same effective per-filter totals. Never derive
// acquired time from the legacy project scalar or from a requested objective.
let selectedProjectContextRead = null;

function projectSessionContextText(projectId, data) {
  const prefix = `Projet existant : ${readableTargetName(projectId)}`;
  const targets = new Map((data.acquisition_intent_targets || []).map(item => [item.acquisition_intent_id, item]));
  const progress = new Map((data.intent_progress_breakdown || []).map(item => [item.acquisition_intent_id, item]));
  const known = value => Number.isFinite(value) && value >= 0;
  const duration = seconds => {
    const rounded = Math.round(seconds);
    return rounded % 3600 === 0 ? `${rounded / 3600} h` : progressDuration(rounded);
  };
  const rows = (data.acquisition_intents || []).filter(item => targets.has(item.acquisition_intent_id)).map(intent => {
    const target = targets.get(intent.acquisition_intent_id), acquired = progress.get(intent.acquisition_intent_id);
    const filter = intent.filter_type === "Ha" ? "Hα" : intent.filter_type || "Filtre à préciser";
    const total = known(acquired?.effective_total_seconds) ? duration(acquired.effective_total_seconds) : "acquis non renseigné";
    const goal = Number.isFinite(target.target_hours) && target.target_hours > 0 ? duration(target.target_hours * 3600) : "objectif à définir";
    return {filter, detail: `${total} sur ${goal}`};
  });
  if (!rows.length) return `${prefix} · Objectif par filtre à renseigner.`;
  return `${prefix} · ${rows.map(row => rows.length === 1 ? `${row.filter} · ${row.detail}` : `${row.filter} : ${row.detail}`).join(" · ")}.`;
}

function updateSelectedProjectContext() {
  const notice = document.querySelector("#availability-selected-project");
  if (!notice) return;
  const projectId = state.selectedProjectId, configuration = state.configuration;
  if (state.discoveryMode || !projectId || !Object.hasOwn(configuration?.projects || {}, projectId)) {
    selectedProjectContextRead = null;
    notice.hidden = true; notice.textContent = "";
    return;
  }
  notice.hidden = false;
  const revision = configuration.profile_revision;
  if (selectedProjectContextRead?.projectId === projectId
      && selectedProjectContextRead.configuration === configuration
      && selectedProjectContextRead.revision === revision) return;
  const owner = {projectId, configuration, revision};
  selectedProjectContextRead = owner;
  const current = () => selectedProjectContextRead === owner && !state.discoveryMode
    && state.selectedProjectId === projectId && state.configuration === configuration
    && configuration.profile_revision === revision;
  notice.textContent = `Projet existant : ${readableTargetName(projectId)} · Lecture de l’avancement…`;
  fetch(`/v1/projects/${encodeURIComponent(projectId)}/progress`).then(async response => {
    if (!response.ok) throw new Error("project progress unavailable");
    const data = await response.json();
    if (!current()) return;
    if (data.project_id !== projectId) throw new Error("project progress mismatch");
    notice.textContent = projectSessionContextText(projectId, data);
  }).catch(() => {
    if (!current()) return;
    // A later explicit return can retry; do not present unknown progress as zero.
    selectedProjectContextRead = null;
    notice.textContent = `Projet existant : ${readableTargetName(projectId)} · Avancement indisponible. Retrouvez-le dans Mes projets.`;
  });
}

function setView(view) {
  if (manualStartUI.pending) closeManualStart();
  const guidanceDialog = document.querySelector("#altitude-guidance-dialog");
  if (guidanceDialog?.open) guidanceDialog.close();
  const guidanceButton = document.querySelector("#availability-altitude-guidance");
  if (guidanceButton) guidanceButton.hidden = !state.selectedProjectId || state.discoveryMode;
  updateSelectedProjectContext();
  invalidateOutcomeHistory();
  state.viewRevision = (state.viewRevision || 0) + 1;
  state.view = view;
  if (view === "equipment") { simpleEquipmentPhase = "optics"; updateEquipmentSearch(); renderSimpleEquipment(); }
  if (view === "recommendation") state.guidedInitialConfiguration = false;
  const wizardVisible = wizardStates.includes(view);
  document.documentElement.dataset.guidedView = view;
  document.querySelector("#target-suggestions").hidden = view !== "discovery";
  ui.configurationLoading.hidden = view !== "loading_configuration";
  ui.configurationError.hidden = view !== "configuration_error";
  ui.onboarding.hidden = !wizardVisible;
  ui.availability.hidden = !["availability", "review"].includes(view);
  ui.availabilityError.hidden = view !== "availability" || !ui.availabilityError.textContent;
  document.querySelector("#review-step").hidden = !["review", "availability"].includes(view) || !state.configurationDraft?.site;
  document.querySelector("#review-configuration-actions").hidden = view !== "review";
  if (["review", "availability"].includes(view) && state.configurationDraft?.site) renderReview();
  updateDiscoveryAvailability();
  document.querySelector("#configuration-projects").hidden = !state.configuration?.configured;
  document.querySelector("#open-observation-catalogue").hidden = view === "review";
  ui.availabilityTimezoneWarning.textContent = view === "review"
    ? "Enregistrez votre configuration pour confirmer le fuseau du site et activer les horaires précis."
    : "Le fuseau horaire du site ne peut pas être déterminé. Vérifiez les coordonnées du site avant de choisir une heure précise.";
  ui.loading.hidden = view !== "loading_recommendation";
  ui.message.hidden = true;
  ui.pendingAcceptance.hidden = view !== "unresolved_acceptance";
  ui.decision.hidden = true;
  ui.refresh.hidden = view !== "recommendation";
  ui.editAvailability.hidden = view !== "recommendation";
  ui.editConfiguration.hidden = !state.configuration?.configured || wizardVisible;

  for (const step of document.querySelectorAll("[data-step]")) {
    step.hidden = step.dataset.step !== view;
  }
  for (const marker of document.querySelectorAll("[data-progress]")) {
    marker.classList.toggle("active", marker.dataset.progress === view);
  }
  if (typeof updateGuidedPresentation === "function") updateGuidedPresentation();
  if (view === "projects" && typeof prepareGuidedProjectCreation === "function") prepareGuidedProjectCreation();
  if (view === "review") {
    requestAnimationFrame(() => document.querySelector("#availability-title")?.focus());
  } else if (wizardVisible) {
    requestAnimationFrame(() => {
      document.querySelector(`[data-step="${view}"] h2`)?.focus();
    });
  } else if (view === "availability") {
    requestAnimationFrame(() => {
      document.querySelector("#availability-title")?.focus();
    });
  }
}

const labels = Object.freeze({
  actions: {
    start_project: "Commencer ce projet",
    continue_project: "Continuer ce projet",
    complete_project: "Terminer ce projet",
    observe: "Observer cette cible",
  },
  quality: {
    excellent: ["Excellente", "Une nuit rare : les conditions soutiennent pleinement cette cible."],
    very_good: ["Très bonne", "Les conditions sont solides pour une session productive."],
    good: ["Bonne", "La nuit est exploitable avec quelques compromis limités."],
    average: ["Moyenne", "La session reste possible, en surveillant le facteur limitant."],
    low: ["Faible", "Les conditions réduisent sensiblement le potentiel de la session."],
  },
  factors: {
    altitude: "Altitude de la cible",
    clouds: "Couverture nuageuse",
    cloud_cover: "Couverture nuageuse",
    moon: "Lumière lunaire",
    seeing: "Turbulence atmosphérique",
    weather: "Conditions météo",
    dew: "Risque de rosée",
    setup: "Configuration matérielle",
  },
  riskLevels: { low: "faible", medium: "modéré", high: "élevé" },
});

function text(selector, value) {
  document.querySelector(selector).textContent = value;
}

function show(view) {
  if (view === "loading") {
    setView("loading_recommendation");
    return;
  }
  setView("recommendation");
  ui.message.hidden = view !== "message";
  ui.decision.hidden = view !== "decision";
}

function duration(hours) {
  const value = Number(hours);
  if (!Number.isFinite(value) || value <= 0) return "Non précisée";
  const whole = Math.floor(value);
  const minutes = Math.round((value - whole) * 60);
  if (!whole) return `${minutes} min`;
  if (!minutes) return `${whole} h`;
  return `${whole} h ${String(minutes).padStart(2, "0")}`;
}

// Decision weather trust carries the evaluated site's zone. Accepted mission DTOs
// have no zone; retain that presentation context until the mission is reopened.
function windowTimezone(decision) {
  const candidate = decision?.weather_trust?.timezone ?? siteTimezone() ?? "UTC";
  try {
    return new NightMeritTime.DateTimeFormat("fr-CH", {timeZone: candidate}).resolvedOptions().timeZone;
  } catch (_) { return "UTC"; }
}

// Use the persisted site timezone, independent of current configuration or browser.
// Older missions without historical timezone retain the UTC fallback.
function missionTimezone(mission, context) {
  const candidate = mission?.site_timezone ?? context?.windowTimezone ?? mission?.windowTimezone ?? "UTC";
  try {
    return new NightMeritTime.DateTimeFormat("fr-CH", {timeZone: candidate}).resolvedOptions().timeZone;
  } catch (_) { return "UTC"; }
}

function missionDateTimeLabel(value, zone) {
  const parsed = new Date(value);
  const label = value && !Number.isNaN(parsed.getTime())
    ? new NightMeritTime.DateTimeFormat("fr-CH", {year:"numeric", month:"2-digit", day:"2-digit",
      hour:"2-digit", minute:"2-digit", hour12:false, timeZone:zone}).format(parsed)
    : "Non précisée";
  return `${label} · ${zone}`;
}

// Describe persisted missions without consulting today's site or filter inventory.
function readableTargetName(key) {
  if (key === "Sh2-129") return "Sh2-129 + Ou4";
  return key === "NorthAmerica" ? "Nébuleuse de l’Amérique du Nord (NGC 7000)" : key;
}

function savedMissionLabel(item) {
  const mission = item.mission;
  const zone = missionTimezone(mission, item);
  const filter = mission.selected_filter?.name || mission.selected_filter?.filter_type || "Filtre non précisé";
  const formatter = new NightMeritTime.DateTimeFormat("fr-CH", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false, timeZone: zone, timeZoneName: "shortOffset",
  });
  const dateTime = value => value && Number.isFinite(Date.parse(value))
    ? formatter.format(new Date(value)) : "Non précisée";
  const savedAt = item.savedAt && Number.isFinite(Date.parse(item.savedAt))
    ? new NightMeritTime.DateTimeFormat("fr-CH", {year:"numeric", month:"2-digit", day:"2-digit",
      hour:"2-digit", minute:"2-digit", second:"2-digit", hour12:false, timeZone:zone, timeZoneName:"shortOffset"}).format(new Date(item.savedAt)) : null;
  return `${readableTargetName(mission.target)} · ${filter} · ${dateTime(mission.window_start)} → ${dateTime(mission.window_end)} · ${zone}${savedAt ? ` · Enregistré le ${savedAt}` : ""}`;
}

function clock(value, timeZone) {
  if (!value) return null;
  if (/^\d{2}:\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return new NightMeritTime.DateTimeFormat("fr-CH", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...(timeZone ? { timeZone } : {}),
  }).format(parsed);
}

function dateLabel(value) {
  if (!value) return "Prochaine nuit disponible";
  const parsed = new Date(`${value}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new NightMeritTime.DateTimeFormat("fr-CH", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(parsed);
}

function siteDateTime(value, timeZone) {
  if (!value) return "Non précisée";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  try {
    return new NightMeritTime.DateTimeFormat("fr-CH", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone,
      timeZoneName: "short",
    }).format(parsed);
  } catch (_error) {
    return String(value);
  }
}

function renderWeatherTrust(weatherTrust, weatherDecision, prefix) {
  const presentationHelper = globalThis.NightMeritPresentation;
  const simulated = presentationHelper?.simulatedWeather(weatherTrust) === true;
  if (prefix === "classic") {
    text("#weather-context-label", simulated ? "Conditions de démonstration" : "Confiance météo");
  }

  const ingressValidated = weatherTrust?.validation_status === "validated"
    && weatherTrust?.freshness_status === "fresh";
  if (!ingressValidated) {
    text(`#${prefix}-weather-status`, "Non disponible");
    text(`#${prefix}-weather-provider`, "Provenance non disponible");
    text(`#${prefix}-weather-age`, "Non évalué");
    text(`#${prefix}-weather-retrieved`, "Non précisée");
    text(`#${prefix}-weather-coverage`, "Non précisée");
    if (prefix === "classic") text("#classic-weather-timezone", "Fuseau du site non disponible.");
    return;
  }

  const zone = weatherTrust.timezone;
  const age = Number(weatherTrust.snapshot_age_minutes);
  const maximumAge = Number(weatherTrust.maximum_age_minutes);
  const presentation = weatherDecision?.presentation;
  text(`#${prefix}-weather-status`, presentation?.label || "Validation météo non renseignée");
  text(
    `#${prefix}-weather-title`,
    presentation?.summary || "Le statut de validation météo n’est pas renseigné dans cette réponse.",
  );
  text(`#${prefix}-weather-provider`, weatherTrust.provider);
  text(
    `#${prefix}-weather-age`,
    Number.isFinite(age)
      ? `Récupérées il y a ${age.toLocaleString("fr-CH")} min${Number.isFinite(maximumAge) ? ` · limite ${maximumAge.toLocaleString("fr-CH")} min` : ""}`
      : "Non évalué",
  );
  text(
    `#${prefix}-weather-retrieved`,
    siteDateTime(weatherTrust.retrieved_at_utc, zone),
  );
  text(
    `#${prefix}-weather-coverage`,
    `${siteDateTime(weatherTrust.valid_from, zone)} → ${siteDateTime(weatherTrust.valid_until, zone)}`,
  );
  if (prefix === "classic") {
    text("#classic-weather-timezone", `Horaires affichés dans le fuseau du site : ${zone}.`);
  }
  if (simulated) {
    text(`#${prefix}-weather-status`, "Météo simulée");
    text(`#${prefix}-weather-title`, presentationHelper.explanation);
    text(`#${prefix}-weather-age`, "Conditions générées pour cet essai ; aucune prévision récupérée");
  }
}

function beginnerReason(value) {
  if (appliedUiMode !== "simple" || typeof value !== "string") return value;
  return value.replace(/Sous-échantillonnage important\s*\([^)]*\)/g, "Les détails les plus fins seront limités avec ce matériel")
    .replace(/Très bon seeing\s*\([^)]*\)/g, "Atmosphère très stable")
    .replace(/seeing/gi, "stabilité de l’atmosphère");
}

function reasonText(reason) {
  if (!reason) return null;
  const title = beginnerReason(reason.title || "Information");
  return reason.value ? `${title} — ${reason.value}` : title;
}

function setList(selector, items, fallback) {
  const list = document.querySelector(selector);
  list.replaceChildren();
  const values = items.filter(Boolean).slice(0, 3);
  if (!values.length) values.push(fallback);
  for (const value of values) {
    const item = document.createElement("li");
    item.textContent = value;
    if (value === fallback) item.className = "empty-insight";
    list.append(item);
  }
}

// Presentation only: T is the accepted acquisition window start, Fin its end.
// Resolve elapsed minutes before formatting in the historical site timezone.
function missionTaskTime(value, mission, zone) {
  const label = String(value ?? "");
  const relative = /^(T|Fin)(?:\s*([+−-])\s*(\d+)\s*min)?$/.exec(label);
  if (!relative) return label || "Horaire non précisé";
  const [, reference, sign, minutes] = relative;
  const amount = Number(minutes || 0);
  const delta = (sign === "-" || sign === "−" ? -1 : 1) * amount;
  const boundary = reference === "T" ? mission.window_start : mission.window_end;
  // Never interpret a naive timestamp using the browser's timezone.
  const explicit = typeof boundary === "string" && /(?:Z|[+-]\d{2}:\d{2})$/i.test(boundary);
  const instant = explicit ? new Date(boundary) : new Date(NaN);
  if (!Number.isNaN(instant.getTime())) {
    instant.setTime(instant.getTime() + delta * 60000);
    return new NightMeritTime.DateTimeFormat("fr-CH", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false, timeZoneName: "shortOffset",
    }).format(instant);
  }
  const event = reference === "T" ? "le début des acquisitions" : "la fin des acquisitions";
  if (!amount) return `${reference === "T" ? "Début" : "Fin"} des acquisitions · heure à confirmer`;
  return `${amount} min ${delta < 0 ? "avant" : "après"} ${event} · heure à confirmer`;
}

function missionTaskTitle(title) {
  return new Map([
    ["Mise en station", "Effectuer la mise en station"],
    ["Autofocus", "Régler la mise au point automatique"],
    ["Flats", "Prendre les images de calibration (flats)"],
  ]).get(title) || title;
}

function renderMission(mission) {
  state.missionConditionsReady = false;
  renderSavedMissionWeather();
  void loadSavedMissionWeatherOrigin(state.acceptedMission);
  state.sessions = [];
  state.activeSessionId = null;
  state.fieldObservationSelectedExecutionId = null;
  syncFieldObservationContext();
  const zone = missionTimezone(mission, state.acceptedMission?.mission === mission ? state.acceptedMission : null);
  const start = clock(mission.window_start, zone);
  const end = clock(mission.window_end, zone);
  text("#mission-title", readableTargetName(mission.target) || "Plan de cette nuit");
  text("#mission-summary", `${mission.site_name ? `Plan de séance enregistré · ${mission.site_name}` : "Plan de séance enregistré"} · Horaires : ${zone}`);
  text("#mission-window", start && end ? `${start} — ${end}` : "À confirmer");
  text("#mission-duration", duration(mission.recommended_hours));
  text("#mission-gain", Number(mission.expected_gain) > 0 ? `+${Math.round(Number(mission.expected_gain))} %` : "Non estimé");

  const equipment = document.querySelector("#mission-equipment");
  equipment.replaceChildren();
  const equipmentItems = (mission.equipment || []).filter(Boolean);
  for (const value of equipmentItems.length ? equipmentItems : ["Configuration non précisée"]) {
    const item = document.createElement("li");
    item.textContent = value;
    if (!equipmentItems.length) item.className = "mission-empty";
    equipment.append(item);
  }

  const filter = mission.selected_filter;
  document.querySelector("#mission-filter-wrap").hidden = !filter;
  text("#mission-filter", filter?.name || "—");

  const tasks = document.querySelector("#mission-tasks");
  tasks.replaceChildren();
  const taskItems = (mission.tasks || []).filter((task) => task?.title);
  for (const task of taskItems) {
    const item = document.createElement("li");
    const time = document.createElement("span");
    const copy = document.createElement("div");
    const title = document.createElement("strong");
    time.className = "task-time";
    copy.className = "task-copy";
    time.textContent = `${missionTaskTime(task.start, mission, zone)} → ${missionTaskTime(task.end, mission, zone)}`;
    title.textContent = missionTaskTitle(task.title);
    copy.append(title);
    if (task.description) {
      const description = document.createElement("small");
      description.textContent = task.description;
      copy.append(description);
    }
    item.append(time, copy);
    tasks.append(item);
  }
  if (!taskItems.length) {
    const item = document.createElement("li");
    item.className = "mission-empty";
    item.textContent = "Plan opérationnel non disponible.";
    tasks.append(item);
  }

  const review = document.createElement("li");
  const reviewWhen = document.createElement("span");
  reviewWhen.className = "task-time";
  reviewWhen.textContent = missionOperationalMinutes(mission).flats === 0
    ? "Après la séance · le lendemain si besoin" : "Après les flats · le lendemain si besoin";
  const reviewCopy = document.createElement("div");
  reviewCopy.className = "task-copy";
  const reviewTitle = document.createElement("strong");
  reviewTitle.textContent = "Trier les images, puis enregistrer les poses utilisables dans mon projet";
  const reviewHelp = document.createElement("small");
  reviewHelp.textContent = "Vérifiez vos clichés et comptez uniquement ceux que vous conservez. Dans la séance photo, renseignez leur temps de pose total pour cette séance, sans les images rejetées ni les flats, darks et bias. Vous confirmerez ensuite son ajout à votre projet.";
  reviewCopy.append(reviewTitle, reviewHelp);
  review.append(reviewWhen, reviewCopy);
  tasks.append(review);

  renderSession();
  reloadSessions({resumeExisting: true}).catch(() => sessionMessage("Sessions momentanément indisponibles. Rechargez avant une action.", {error: true}));

}

// Recheck the whole stored plan so setup/flats are not deducted again.
// Historical plans keep their saved task offsets and are never rewritten.
function missionOperationalMinutes(mission) {
  let preparation = null, flats = null;
  for (const task of mission?.tasks || []) {
    for (const value of [task.start, task.end]) {
      const setup = /^T(?:\s*[-−]\s*(\d+)\s*min)?$/.exec(String(value));
      const calibration = /^Fin(?:\s*\+\s*(\d+)\s*min)?$/.exec(String(value));
      if (setup) preparation = Math.max(preparation ?? 0, Number(setup[1] || 0));
      if (calibration) flats = Math.max(flats ?? 0, Number(calibration[1] || 0));
    }
  }
  return {preparation, flats};
}

function missionPlanWindow(mission) {
  const {preparation, flats} = missionOperationalMinutes(mission);
  const shift = (value, minutes) => {
    if (!minutes || !Number.isFinite(Date.parse(value))) return value;
    return new Date(Date.parse(value) + minutes * 60000).toISOString();
  };
  return {start: shift(mission?.window_start, -(preparation || 0)), end: shift(mission?.window_end, flats || 0)};
}

function renderSavedMissionWeather() {
  const accepted = state.acceptedMission;
  if (!accepted?.mission) return;
  const check = state.missionWeatherChecks[accepted.mission_id];
  const trust = check?.trust || state.missionWeatherOrigins[accepted.mission_id];
  const zone = missionTimezone(accepted.mission, accepted);
  const expired = check?.trust && ["favorable", "simulated", "caution", "revise", "choice_required"].includes(check.status) && Number.isFinite(check.receivedAt)
    && (performance.now() - check.receivedAt) / 60000 + (check.trust?.snapshot_age_minutes ?? Infinity)
      > (check.trust?.maximum_age_minutes ?? 90);
  const differentSite = check && check.siteFingerprint !== decisionSiteFingerprint();
  text("#mission-weather-status", differentSite
    ? "Le site a changé depuis la vérification : actualisez pour confirmer ce plan."
    : expired ? "Cette vérification météo a vieilli : actualisez avant de commencer."
    : check?.summary || "Plan enregistré : les conditions météo restent à revérifier avant de commencer.");
  const date = trust?.retrieved_at_utc ? siteDateTime(trust.retrieved_at_utc, zone) : "Date de collecte non disponible";
  text("#mission-weather-collection", `${/simul/i.test(trust?.provider || "") ? "Météo simulée" : "Prévisions"} : ${date} · ${zone}. ${check?.collection || ""} Le plan enregistré est conservé. Les vérifications affichées sont limitées à cette ouverture de NightMerit.`);
}

async function loadSavedMissionWeatherOrigin(accepted) {
  if (!accepted?.decision_id || Object.hasOwn(state.missionWeatherOrigins, accepted.mission_id)) return;
  state.missionWeatherOrigins[accepted.mission_id] = null;
  try {
    const response = await fetch(`/v1/analysis-history/${encodeURIComponent(accepted.decision_id)}`, {cache:"no-store"});
    if (!response.ok) return;
    const record = await response.json();
    if (record.decision_id !== accepted.decision_id) return;
    state.missionWeatherOrigins[accepted.mission_id] = record.result?.weather_trust || record.result?.refusal_weather || null;
    if (state.acceptedMission?.mission_id === accepted.mission_id) renderSavedMissionWeather();
  } catch (_) { /* An unavailable archive cannot validate today's weather. */ }
}

function saveMissionWeatherCheck(recheck, payload) {
  if (!recheck?.accepted) return;
  const accepted = recheck.accepted;
  const previousCheck = state.missionWeatherChecks[accepted.mission_id];
  const previous = previousCheck?.trust || state.missionWeatherOrigins[accepted.mission_id];
  const summary = NightMeritSavedPlanWeather.summarize(accepted, payload, previous);
  const checkedAt = new Date().toISOString();
  const assessment = payload?.acquisition_intent_assessments?.find(item =>
    item.acquisition_intent_id === (accepted.acquisitionIntentId || accepted.mission.acquisition_intent_id));
  const reason = payload?.weather_decision?.presentation?.summary || assessment?.explanation
    || "Le motif détaillé du dernier refus n’est pas disponible.";
  const lastRefusal = summary.status === "refused"
    ? {reason: typeof reason === "string" ? reason : "Le motif détaillé du dernier refus n’est pas disponible.", checkedAt}
    : !payload && previousCheck?.siteFingerprint === recheck.siteFingerprint ? previousCheck.lastRefusal : null;
  state.missionWeatherChecks[accepted.mission_id] = {
    ...summary, checkedAt, lastRefusal, failed: !payload,
    siteFingerprint: recheck.siteFingerprint, receivedAt: performance.now(),
  };
}

async function checkMissionConditions() {
  if (guardUnresolvedAcceptance() || state.requestingRecommendation || state.sessionBusy
      || !state.missionConditionsReady || state.sessionWriteUncertain || state.sessions.some(item =>
        ["in_progress", "unconfirmed"].includes(item.execution?.status))) return;
  const accepted = state.acceptedMission;
  const mission = accepted?.mission;
  const projectId = accepted?.selectedCatalogKey;
  const planWindow = missionPlanWindow(mission);
  const start = Date.parse(planWindow.start);
  const end = Date.parse(planWindow.end);
  if (ui.mission.open) ui.mission.close();
  if (!projectId || !Object.hasOwn(state.configuration?.projects || {}, projectId)) {
    navigateGuidedProjects();
    showFormError("Le projet de cette mission n’est plus disponible. Choisissez un projet enregistré avant une nouvelle analyse.");
    return;
  }
  prepareGuidedSession({projectId});
  if (state.view !== "availability" || state.selectedProjectId !== projectId) return;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) {
    showAvailabilityError("Les horaires de cette mission sont incomplets. Indiquez le créneau à vérifier. La mission enregistrée est conservée.");
    return;
  }
  const zone = currentSiteTimezone();
  if (!zone) {
    showAvailabilityError("Vérifiez le fuseau horaire de votre site avant de reprendre les horaires de cette mission. La mission enregistrée est conservée.");
    return;
  }
  document.querySelector('input[name="availability-mode"][value="fixed_window"]').checked = true;
  let startLocal, endLocal;
  try {
    startLocal = formatDateTimeLocalInZone(new Date(start), zone);
    endLocal = formatDateTimeLocalInZone(new Date(end), zone);
  } catch (_) {
    showAvailabilityError("Le fuseau horaire du site n’est pas utilisable. Vérifiez votre site avant de relancer l’analyse.");
    return;
  }
  const operational = missionOperationalMinutes(mission);
  if (operational.preparation !== null) document.querySelector("#availability-preparation-minutes").value = operational.preparation;
  if (operational.flats !== null) document.querySelector("#availability-flats-minutes").value = operational.flats;
  document.querySelector("#availability-start").value = startLocal;
  document.querySelector("#availability-end").value = endLocal;
  // Keep the original instants, including repeated local times at a clock change.
  // A persisted mission need not have an in-memory acceptance fingerprint.
  const recheckFormatter = new NightMeritTime.DateTimeFormat("fr-CH", {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    hour12: false, timeZone: zone, timeZoneName: "shortOffset",
  });
  const offsetAt = instant => recheckFormatter.formatToParts(new Date(instant))
    .find(part => part.type === "timeZoneName")?.value;
  const clockChangeNote = offsetAt(start) !== offsetAt(end)
    ? " Le décalage horaire change pendant ce créneau : les heures locales peuvent se répéter ou être sautées." : "";
  const localWindowNote = missionTimezone(mission, accepted) !== zone
    ? ` Horaires sur ce site : ${recheckFormatter.format(new Date(start))} → ${recheckFormatter.format(new Date(end))}.` : "";
  state.missionRecheck = {
    accepted: structuredClone(accepted),
    projectId, start: planWindow.start, end: planWindow.end,
    startLocal, endLocal, siteFingerprint: decisionSiteFingerprint(),
    summary: `Mission enregistrée : ${savedMissionLabel(accepted)}. Site à vérifier : ${state.configuration.site.name} (${zone}).${localWindowNote} Durée réelle : ${usablePoseDuration((end - start) / 1000)}.${clockChangeNote} Confirmez ce créneau ou modifiez-le avant de lancer l’analyse.`,
  };
  updateAvailabilityFields();
  updateGuidedPresentation();
}

function showAcceptanceStatus(message, { error = false } = {}) {
  ui.acceptanceStatus.textContent = message || "";
  ui.acceptanceStatus.hidden = !message;
  ui.acceptanceStatus.classList.toggle("error", error);
}

function formatRecommendationConfidence(confidence) {
  if (typeof confidence !== "number" || !Number.isFinite(confidence)) {
    return null;
  }
  const value = confidence;
  if (value < 0 || value > 1) return null;
  return `${Math.round(value * 100)} %`;
}

function renderRecommendationConfidence(confidence) {
  const formatted = formatRecommendationConfidence(confidence);
  ui.recommendationConfidence.textContent = formatted || "";
  ui.recommendationConfidencePanel.hidden = formatted === null;
}

function clearAlternatives() {
  ui.alternativesList.replaceChildren();
  ui.alternatives.hidden = true;
}

function alternativeReasonText(reason) {
  const value = reason?.rendered?.classic_text || reason?.message;
  return typeof value === "string" && value.trim() && value.trim() !== "."
    ? value.trim() : null;
}

function intentMode(subject) {
  if (!subject?.acquisition_intent_selection_status) return "legacy";
  if (subject.acquisition_intent_selection_status === "no_eligible_intent") return "none";
  const frontier = subject.viable_acquisition_intent_ids || [];
  const options = subject.acquisition_intent_options || [];
  if (!Array.isArray(frontier) || !Array.isArray(options)
      || options.length !== frontier.length
      || options.some((option, index) => option.acquisition_intent_id !== frontier[index]
        || !option.label)) return "unavailable";
  if (frontier.length === 1 && subject.selected_acquisition_intent_id === frontier[0]) return "unique";
  if (frontier.length > 1 && subject.selected_acquisition_intent_id === null) return "multiple";
  return "unavailable";
}

const intentStatusLabels = Object.freeze({
  eligible: "Éligible",
  not_eligible: "Non éligible",
  insufficient_evidence: "Preuves insuffisantes",
});

const intentReasonLabels = Object.freeze({
  intent_not_in_imaging_field: "Cette prise de vue ne fait pas partie du champ défini.",
  intent_not_targeted_by_project: "Cette prise de vue n’est pas ciblée par le projet.",
  intent_target_completed: "L’objectif de cette prise de vue est déjà atteint.",
  required_filter_unavailable: "Le filtre requis n’est pas disponible dans cette configuration.",
  insufficient_actionable_productive_window: "La fenêtre productive continue est trop courte.",
  setup_capabilities_missing: "Les capacités de la configuration ne sont pas suffisamment documentées.",
  productive_window_evidence_missing: "La preuve de fenêtre productive est insuffisante.",
  weather_evidence_insufficient: "Les preuves météo sont insuffisantes pour confirmer cette prise de vue.",
  filter_profile_evidence_insufficient: "Le profil optique du filtre n’est pas suffisamment établi.",
  lunar_evidence_insufficient: "Les preuves lunaires sont insuffisantes pour comparer cette prise de vue.",
});

function intentReasonText(code) {
  return intentReasonLabels[code] || `Raison non traduite : ${code}`;
}

function renderIntentAssessments(container, assessments) {
  if (!Array.isArray(assessments) || !assessments.length) return;
  const list = document.createElement("ul");
  list.className = "intent-assessments";
  for (const assessment of assessments) {
    const item = document.createElement("li");
    const heading = document.createElement("strong");
    const status = intentStatusLabels[assessment?.status] || "Statut indisponible";
    heading.textContent = `${assessment?.label || assessment?.acquisition_intent_id || "Prise de vue"} — ${status}`;
    item.append(heading);
    const reasonCodes = Array.isArray(assessment?.reason_codes)
      ? assessment.reason_codes : [];
    if (reasonCodes.length) {
      const reasons = document.createElement("ul");
      for (const code of reasonCodes) {
        const reason = document.createElement("li");
        reason.textContent = intentReasonText(code);
        reason.dataset.reasonCode = code;
        reasons.append(reason);
      }
      item.append(reasons);
    }
    list.append(item);
  }
  container.append(list);
}

function joinedIntentLabels(assessments) {
  const labels = (Array.isArray(assessments) ? assessments : [])
    .map((assessment) => assessment?.label)
    .filter(Boolean);
  if (labels.length < 2) return labels[0] || "Prises de vue";
  return `${labels.slice(0, -1).join(", ")} et ${labels.at(-1)}`;
}

function intentFilterType(intent) {
  const labelType = intent?.label?.split(" · ")[0]?.trim();
  return labelType || intent?.filter_type?.replaceAll("_", " ") || "non précisé";
}

function filterCardCopy(decision) {
  const assessments = Array.isArray(decision.acquisition_intent_assessments)
    ? decision.acquisition_intent_assessments : [];
  const filter = decision.selected_filter;
  const selectedIntentId = decision.selected_acquisition_intent_id;
  const selectedIntent = assessments.find(
    (assessment) => assessment?.acquisition_intent_id === selectedIntentId,
  ) || (Array.isArray(decision.acquisition_intent_options)
    ? decision.acquisition_intent_options.find(
      (option) => option?.acquisition_intent_id === selectedIntentId,
    ) : null);

  if (selectedIntent) {
    const otherAssessments = assessments.filter(
      (assessment) => assessment?.acquisition_intent_id !== selectedIntentId,
    );
    const detail = `${(selectedIntent.label || selectedIntentId).replace(/NorthAmerica/g, readableTargetName("NorthAmerica"))} recommandé${otherAssessments.length
      ? ` ; ${joinedIntentLabels(otherAssessments)} également évalué${otherAssessments.length > 1 ? "s" : ""}`
      : ""}`;
    return {
      value: `Type requis : ${intentFilterType(selectedIntent)}`,
      note: filter?.name
        ? `Filtre matériel : ${filter.name}`
        : "Filtre matériel non renseigné",
      detail,
    };
  }

  if (assessments.length) {
    return {
      value: "Aucun type de filtre retenu",
      note: filter?.name ? `Filtre matériel : ${filter.name}` : "Filtre matériel non renseigné",
      detail: `${joinedIntentLabels(assessments)} évalués`,
    };
  }

  return {
    value: filter?.name ? `Filtre matériel : ${filter.name}` : "Filtre non précisé",
    note: filter?.filter_type ? filter.filter_type.replaceAll("_", " ") : "",
    detail: "",
  };
}

function renderIntentChoice(container, subject, selectId) {
  container.replaceChildren();
  const mode = intentMode(subject);
  container.hidden = mode === "legacy";
  if (mode === "legacy") return;
  if (mode === "unique") {
    container.textContent = `Acquisition prévue : ${subject.acquisition_intent_options[0].label.replace(/NorthAmerica/g, readableTargetName("NorthAmerica"))}`;
    return;
  }
  if (mode === "none" || mode === "unavailable") {
    const warning = document.createElement("span");
    warning.className = "intent-warning";
    warning.textContent = mode === "none"
      ? "Aucune acquisition recommandée pour cette nuit. Aucune prise de vue de ce champ ne répond aux critères de sélection."
      : "Le choix de prise de vue est indisponible. Actualisez la recommandation.";
    container.append(warning);
    if (mode === "none") {
      renderIntentAssessments(
        container,
        subject.acquisition_intent_assessments,
      );
    }
    return;
  }
  const label = document.createElement("label");
  label.htmlFor = selectId;
  label.textContent = "Choisissez votre prise de vue pour créer la mission";
  const select = document.createElement("select");
  select.id = selectId;
  select.append(new Option("Choisir une prise de vue", ""));
  for (const option of subject.acquisition_intent_options) {
    select.append(new Option(option.label, option.acquisition_intent_id));
  }
  select.addEventListener("change", () => {
    if (state.acceptedMission) return;
    showAcceptanceStatus("");
    restoreAcceptanceControls();
  });
  container.append(label, select);
}

function pendingIntentChoice(subject) {
  return subject?.acquisition_intent_choice_available === true
    && subject.status === "no_mission"
    && subject.creation_refusal === "preselection_evidence_cannot_authorize_mission"
    && intentMode(subject) === "multiple";
}

function chosenIntent(subject, container) {
  const mode = intentMode(subject);
  if (mode === "legacy") return null;
  if (mode === "unique") return subject.selected_acquisition_intent_id;
  if (mode !== "multiple") return undefined;
  const value = container?.querySelector("select")?.value;
  return subject.viable_acquisition_intent_ids.includes(value) ? value : undefined;
}

function renderAlternatives(decision) {
  clearAlternatives();
  const alternatives = (Array.isArray(decision.alternatives) ? decision.alternatives : [])
    .filter((alternative) => (
      typeof alternative?.catalog_key === "string"
      && alternative.catalog_key.trim()
      && alternative.target_decision_status === "viable"
      && !["none", "unavailable"].includes(intentMode(alternative))
    ))
    .slice(0, 2);
  if (!alternatives.length || !decision.decision_id) return;

  for (const alternative of alternatives) {
    const displayTarget = alternative.target || alternative.catalog_key;
    const card = document.createElement("article");
    const copy = document.createElement("div");
    const name = document.createElement("h4");
    const reasons = document.createElement("ul");
    const intentChoice = document.createElement("div");
    const button = document.createElement("button");
    card.className = "alternative-card";
    if (alternative.acquisition_intent_selection_status) card.classList.add("has-intent");
    copy.className = "alternative-copy";
    name.textContent = displayTarget;
    reasons.className = "alternative-reasons";
    const reasonTexts = (alternative.reasons || [])
      .map(alternativeReasonText)
      .filter(Boolean)
      .slice(0, 2);
    if (!reasonTexts.length && decision.weather_decision?.admissibility === "caution") {
      reasonTexts.push("Autre cible exploitable, sous réserve des conditions météo.");
    }
    for (const reasonText of reasonTexts) {
      const item = document.createElement("li");
      item.textContent = reasonText;
      reasons.append(item);
    }
    copy.append(name);
    if (reasonTexts.length) copy.append(reasons);
    intentChoice.className = "intent-choice";
    renderIntentChoice(intentChoice, alternative, `alternative-intent-${alternative.catalog_key}`);
    if (!intentChoice.hidden) copy.append(intentChoice);

    button.type = "button";
    button.className = "mission-button alternative-button";
    button.textContent = `Photographier ${displayTarget}`;
    button.dataset.acceptanceSource = "alternative";
    button.dataset.catalogKey = alternative.catalog_key;
    button.dataset.decisionId = decision.decision_id;
    button.hidden = ["none", "unavailable"].includes(intentMode(alternative));
    button.addEventListener("click", () => acceptRecommendation({
      source: "alternative",
      selectedCatalogKey: alternative.catalog_key,
      expectedDecisionId: decision.decision_id,
      triggerButton: button,
      selectedTarget: displayTarget,
    }));
    card.append(copy, button);
    ui.alternativesList.append(card);
  }
  ui.alternatives.hidden = false;
}

function acceptanceControls() {
  return [ui.openMission, ...ui.alternativesList.querySelectorAll("button")];
}

function intentReady(button) {
  const decision = state.currentDecision;
  if (!decision) return false;
  if (button === ui.openMission && ((decision.target_decision_status !== "recommended" && !pendingIntentChoice(decision))
      || !decision.decision_id || !decision.catalog_key)) return false;
  const subject = button === ui.openMission ? decision
    : (decision.alternatives || []).find((item) => item.catalog_key === button.dataset.catalogKey);
  if (!subject || (button !== ui.openMission && subject.target_decision_status !== "viable")) return false;
  const container = button === ui.openMission ? ui.primaryIntentChoice
    : button.closest(".alternative-card")?.querySelector(".intent-choice");
  return chosenIntent(subject, container) !== undefined;
}

function disableAcceptanceControls(disabled) {
  for (const button of acceptanceControls()) button.disabled = disabled;
}

function showAcceptedIntent(subject, container, intentId) {
  if (intentMode(subject) === "legacy") return intentId === null;
  const option = subject.acquisition_intent_options?.find(
    (item) => item.acquisition_intent_id === intentId
  );
  if (!option) return false;
  container.replaceChildren();
  container.hidden = false;
  container.textContent = `Acquisition choisie : ${option.label}`;
  return true;
}

function restoreAcceptanceControls() {
  disableAcceptanceControls(Boolean(state.acceptanceBlocked || state.acceptedMission));
  if (!state.acceptanceBlocked && !state.acceptedMission) {
    for (const button of acceptanceControls()) button.disabled = !intentReady(button);
  }
  if (state.pendingAcceptanceAttempt) {
    disableAcceptanceControls(true);
    const pending = state.pendingAcceptanceAttempt;
    const selected = acceptanceControls().find((button) => (
      button.dataset.acceptanceSource === pending.source
      && button.dataset.catalogKey === pending.selected_catalog_key
      && button.dataset.decisionId === pending.decision_id
    ));
    if (selected) selected.disabled = !intentReady(selected);
    return;
  }
  if (state.acceptedMission) {
    const selected = acceptanceControls().find((button) => (
      button.dataset.acceptanceSource === state.acceptedMission.source
      && button.dataset.catalogKey === state.acceptedMission.selectedCatalogKey
    ));
    if (selected) {
      selected.disabled = false;
      selected.textContent = "Ouvrir ce plan";
    }
  }
}

function sameAcceptanceIntent(attempt, intent) {
  return attempt.decision_id === intent.decision_id
    && attempt.source === intent.source
    && attempt.selected_catalog_key === intent.selected_catalog_key
    && attempt.acquisition_intent_id === intent.acquisition_intent_id;
}

function parsePendingAcceptance(raw) {
  let stored;
  try {
    stored = JSON.parse(raw);
  } catch (_error) {
    return null;
  }
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return null;
  const storedKeys = Object.keys(stored).sort();
  if (storedKeys.join(",") !== "request,state,version") return null;
  if (
    ![1, PENDING_ACCEPTANCE_STORAGE_VERSION].includes(stored.version)
    || stored.state !== "unresolved"
    || !stored.request
    || typeof stored.request !== "object"
    || Array.isArray(stored.request)
  ) return null;
  const request = stored.request;
  const requestKeys = Object.keys(request).sort();
  if (
    requestKeys.join(",") !== (stored.version === 1
      ? "acceptance_request_id,decision_id,selected_at,selected_catalog_key,source"
      : "acceptance_request_id,acquisition_intent_id,decision_id,selected_at,selected_catalog_key,source")
  ) return null;
  const identityPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
  const timestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  if (
    typeof request.acceptance_request_id !== "string"
    || !identityPattern.test(request.acceptance_request_id)
    || typeof request.decision_id !== "string"
    || !identityPattern.test(request.decision_id)
    || !["primary_recommendation", "alternative"].includes(request.source)
    || typeof request.selected_catalog_key !== "string"
    || !request.selected_catalog_key.trim()
    || (stored.version === 2 && request.acquisition_intent_id !== null
      && (typeof request.acquisition_intent_id !== "string" || !request.acquisition_intent_id.trim()))
    || !timestampPattern.test(request.selected_at)
    || !Number.isFinite(Date.parse(request.selected_at))
    || new Date(request.selected_at).toISOString() !== request.selected_at
  ) return null;
  return Object.freeze({
    acceptance_request_id: request.acceptance_request_id,
    decision_id: request.decision_id,
    source: request.source,
    selected_catalog_key: request.selected_catalog_key,
    acquisition_intent_id: request.acquisition_intent_id ?? null,
    selected_at: request.selected_at,
  });
}

function persistPendingAcceptanceAttempt(attempt) {
  localStorage.setItem(PENDING_ACCEPTANCE_STORAGE_KEY, JSON.stringify({
    version: PENDING_ACCEPTANCE_STORAGE_VERSION,
    state: "unresolved",
    request: attempt,
  }));
}

function restorePendingAcceptanceAttempt() {
  let raw;
  try {
    raw = localStorage.getItem(PENDING_ACCEPTANCE_STORAGE_KEY);
  } catch (_error) {
    state.pendingAcceptanceStorageInvalid = true;
    return true;
  }
  if (raw === null) return false;
  const attempt = parsePendingAcceptance(raw);
  if (!attempt) {
    state.pendingAcceptanceStorageInvalid = true;
    return true;
  }
  state.pendingAcceptanceAttempt = Object.freeze(attempt);
  return true;
}

function showUnresolvedAcceptance({ malformed = state.pendingAcceptanceStorageInvalid } = {}) {
  ui.pendingAcceptanceMessage.textContent = malformed
    ? "La sélection en attente ne peut pas être relue de façon sûre. NightMerit bloque toute nouvelle sélection pour éviter un doublon."
    : "Le résultat de votre sélection n’a pas pu être confirmé. NightMerit doit vérifier cette sélection avant de poursuivre.";
  ui.retryPendingAcceptance.disabled = malformed || state.acceptingRecommendation;
  // Refreshing the active recovery screen is not a navigation.
  if (state.view !== "unresolved_acceptance") setView("unresolved_acceptance");
}

function hasUnresolvedAcceptance() {
  return Boolean(
    state.pendingAcceptanceAttempt || state.pendingAcceptanceStorageInvalid
  );
}

function guardUnresolvedAcceptance() {
  if (!hasUnresolvedAcceptance()) return false;
  showUnresolvedAcceptance();
  return true;
}

function acceptanceAttempt(intent) {
  const existing = state.pendingAcceptanceAttempt;
  if (existing) {
    if (sameAcceptanceIntent(existing, intent)) return existing;
    return null;
  }
  const attempt = Object.freeze({
    acceptance_request_id: crypto.randomUUID(),
    decision_id: intent.decision_id,
    source: intent.source,
    selected_catalog_key: intent.selected_catalog_key,
    acquisition_intent_id: intent.acquisition_intent_id,
    selected_at: new Date().toISOString(),
  });
  persistPendingAcceptanceAttempt(attempt);
  state.pendingAcceptanceAttempt = attempt;
  return attempt;
}

function clearPendingAcceptanceAttempt(attempt) {
  if (!attempt || state.pendingAcceptanceAttempt?.acceptance_request_id !== attempt.acceptance_request_id) return false;
  const stored = localStorage.getItem(PENDING_ACCEPTANCE_STORAGE_KEY);
  if (stored !== null && parsePendingAcceptance(stored)?.acceptance_request_id !== attempt.acceptance_request_id) return false;
  localStorage.removeItem(PENDING_ACCEPTANCE_STORAGE_KEY);
  state.pendingAcceptanceAttempt = null;
  state.pendingAcceptanceStorageInvalid = false;
  return true;
}

function resetMissionPresentation() {
  text("#mission-title", "—");
  text("#mission-summary", "—");
  text("#mission-window", "—");
  text("#mission-duration", "—");
  text("#mission-gain", "—");
  text("#mission-filter", "—");
  document.querySelector("#mission-filter-wrap").hidden = true;
  document.querySelector("#mission-equipment").replaceChildren();
  document.querySelector("#mission-tasks").replaceChildren();
}

function clearAcceptedMission() {
  state.acceptedMission = null;
  // Clearing the current analysis must preserve access to persisted plans.
  ui.savedMissionEntry.hidden = !state.savedMissionProjectId && !state.savedMissionHistoryUnavailable
    && !(state.savedMissions || []).some(item => item?.mission && item.source === "persisted");
  state.acceptingRecommendation = false;
  state.acceptanceRequestOwner = null;
  state.acceptanceBlocked = false;
  showAcceptanceStatus("");
  if (ui.mission.open) ui.mission.close();
  resetMissionPresentation();
  clearAlternatives();
}

function comparisonDuration(hours) {
  if (!Number.isFinite(hours) || hours < 0) return 'non renseigné';
  if (hours === 0) return '0 min';
  const value = hours * 60;
  if (!Number.isFinite(value)) return `${hours} h`;
  // Suppress floating-point noise at exact minute boundaries without rounding
  // genuine seconds into the next minute or hiding a positive remainder.
  const minutes = Math.floor(value + Number.EPSILON * Math.max(1, value) * 4);
  if (minutes === 0) return '< 1 min';
  const wholeHours = Math.floor(minutes / 60), rest = minutes % 60;
  if (!wholeHours) return `${rest} min`;
  return rest ? `${wholeHours} h ${String(rest).padStart(2, '0')}` : `${wholeHours} h`;
}

function createTonightProjectSummary(payload, accepted = null) {
  if (!['available', 'no_mission'].includes(payload.status)) return null;
  const pendingChoice = pendingIntentChoice(payload);
  // Only a matching server-confirmed mission can replace the pending display.
  const confirmed = accepted?.decision_id === payload.decision_id
    && accepted?.selectedCatalogKey === payload.catalog_key
    && accepted?.mission_id && accepted.mission?.mission_id === accepted.mission_id
    && typeof accepted.acquisitionIntentId === 'string'
    && accepted.mission.acquisition_intent_id === accepted.acquisitionIntentId
    && accepted.mission.decision_id === payload.decision_id
    && payload.viable_acquisition_intent_ids?.includes(accepted.acquisitionIntentId) ? accepted : null;
  const pending = pendingChoice && !confirmed;
  if ((!pendingChoice && (payload.status !== 'available' || payload.target_decision_status !== 'recommended'))
      || (payload.weather_decision?.admissibility && payload.weather_decision.admissibility !== 'admissible')
      || ['none', 'unavailable'].includes(intentMode(payload))) return null;
  const projects = (payload.project_comparison || []).filter(project => project.project_id === payload.catalog_key);
  if (projects.length !== 1) return null;
  const project = projects[0];
  const intentId = confirmed?.acquisitionIntentId || (pending ? null : payload.selected_acquisition_intent_id);
  const rows = intentId ? project.filters.filter(row => row.acquisition_intent_id === intentId) : [];
  const row = rows.length === 1 ? rows[0] : null;
  const option = intentId ? payload.acquisition_intent_options?.find(item => item.acquisition_intent_id === intentId) : null;
  const filter = pending ? 'Filtre à confirmer' : option?.label
    || (row ? (row.filter_type === 'Ha' ? 'Hα' : row.filter_type) : payload.selected_filter?.name || 'Filtre non renseigné');
  const section = document.createElement('section'); section.className = 'project-tonight-summary';
  const heading = document.createElement('h3'); heading.textContent = confirmed ? 'Plan confirmé pour ce soir' : 'Pour ce soir';
  const choice = document.createElement('p'); choice.className = 'project-tonight-choice';
  choice.textContent = `${readableTargetName(project.project_id)} — ${filter}`;
  section.append(heading, choice);
  const progress = document.createElement('p'); progress.className = 'project-tonight-progress';
  progress.textContent = pending ? 'Choisissez puis confirmez votre filtre pour afficher le temps acquis et le reste à faire.'
    : row ? `Objectif ${comparisonDuration(row.target_hours)} · Déjà acquis ${comparisonDuration(row.acquired_hours)} · Reste à faire ${comparisonDuration(row.remaining_hours)}`
      : 'Avancement non renseigné pour cette prise de vue.';
  section.append(progress);
  const timing = document.createElement('p'); timing.className = 'project-tonight-timing';
  if (pending) {
    timing.textContent = 'Créneau et durée à confirmer après le choix du filtre.';
  } else {
    const source = confirmed?.mission || payload;
    const start = Date.parse(source.window_start), end = Date.parse(source.window_end);
    const zone = confirmed ? missionTimezone(source, confirmed) : windowTimezone(payload);
    timing.textContent = Number.isFinite(start) && Number.isFinite(end) && end > start
      ? `Créneau : ${siteDateTime(source.window_start, zone)} → ${siteDateTime(source.window_end, zone)} (${zone}).`
      : 'Créneau à confirmer.';
    timing.textContent += ` Durée productive estimée : ${comparisonDuration(source.recommended_hours)}.`;
  }
  section.append(timing);
  const explanation = confirmed ? {information: (confirmed.mission.reasons || []).filter(reason => reason.severity !== 'warning')}
    : payload.explanation;
  const reasons = [...(explanation?.positives || []), ...(explanation?.information || [])]
    .filter(reason => reason && ((typeof reason.title === 'string' && reason.title.trim())
      || (typeof reason.value === 'string' && reason.value.trim())))
    .map(reasonText).filter(Boolean);
  const details = document.createElement('details'); details.className = 'project-tonight-reasons';
  const why = document.createElement('summary'); why.textContent = 'Pourquoi cette proposition ?';
  details.append(why);
  const supplied = [...new Set(reasons)].slice(0, 3);
  if (supplied.length) {
    const list = document.createElement('ul');
    for (const reason of supplied) {
      const item = document.createElement('li'); item.textContent = reason; list.append(item);
    }
    details.append(list);
  } else {
    const missing = document.createElement('p');
    missing.textContent = 'Aucune justification détaillée n’est disponible pour cette proposition.';
    details.append(missing);
  }
  section.append(details);
  const warnings = (confirmed?.mission?.reasons || []).filter(reason => reason.severity === 'warning').map(reasonText).filter(Boolean);
  if (warnings.length) {
    const warning = document.createElement('p'); warning.className = 'decision-warning';
    warning.textContent = [...new Set(warnings)].join(' '); section.append(warning);
  }
  const note = document.createElement('p'); note.className = 'field-note';
  note.textContent = confirmed ? 'Plan enregistré. Le temps acquis ne change pas lors de cette confirmation.'
    : 'L’avancement concerne le projet sur plusieurs nuits. Cette recherche n’ajoute aucun plan ni crédit.';
  section.append(note);
  return section;
}

function renderProjectComparison(payload, parent, accepted = null) {
  parent.querySelector('.project-comparison')?.remove();
  if (!payload.project_comparison) return;
  const section = document.createElement('section'); section.className = 'project-comparison';
  const tonight = createTonightProjectSummary(payload, accepted);
  let balance = section;
  if (tonight) {
    section.append(tonight);
    balance = document.createElement('details'); balance.dataset.modeDisclosure = '';
    balance.open = appliedUiMode === 'pro';
    const summary = document.createElement('summary'); summary.textContent = 'Voir l’avancement de mes projets';
    balance.append(summary); section.append(balance);
  } else {
    const heading = document.createElement('h3'); heading.textContent = 'Quel projet avancer ce soir ?';
    section.append(heading);
  }
  const note = document.createElement('p'); note.textContent = 'Projets enregistrés uniquement. Les conditions du ciel, le matériel et vos horaires restent déterminants. Aucun plan ni crédit ajouté par cette recherche.';
  balance.append(note);
  for (const project of payload.project_comparison) {
    const title = document.createElement('h4'); title.textContent = readableTargetName(project.project_id);
    balance.append(title);
    if (!project.filters.length) {
      const p = document.createElement('p'); p.textContent = 'Objectifs et avancement par filtre à renseigner avant comparaison.'; balance.append(p);
    }
    for (const row of project.filters) {
      const format = comparisonDuration;
      const p = document.createElement('p');
      p.textContent = `${row.filter_type === 'Ha' ? 'Hα' : row.filter_type} : objectif ${format(row.target_hours)} · acquis ${format(row.acquired_hours)} · restant ${format(row.remaining_hours)}${row.status === 'completed' ? ' · Objectif atteint' : row.status === 'incomplete_data' ? ' · Données à compléter' : ''}`;
      balance.append(p);
    }
  }
  const essential = tonight && parent.querySelector('#decision-essential');
  if (essential) essential.after(section);
  else parent.append(section);
}

function renderDecision(decision) {
  if (decision.project_comparison) renderProjectComparison(decision, document.querySelector('#decision'));
  else document.querySelector('#decision .project-comparison')?.remove?.();
  clearAcceptedMission();
  setCurrentFieldObservationDecision(decision);

  const productivity = decision.productivity;
  const actionableHours = decision.recommended_hours;
  const firstWindow = productivity?.windows?.find((window) => window.productive)
    || productivity?.windows?.[0];
  const zone = windowTimezone(decision);
  const start = clock(decision.window_start, zone) || firstWindow?.start_time || null;
  const end = clock(decision.window_end, zone) || firstWindow?.end_time || null;
  const quality = decision.astro_quality;
  const qualityScore = quality?.decision_eligible === true ? Math.round(Number(quality.decision_score)) : null;
  const qualityCopy = quality && quality.decision_eligible !== true
    ? ["Preuves AQI insuffisantes", "Score partiel non comparable ; compléter les mesures avant utilisation décisionnelle."]
    : labels.quality[quality?.label] || ["Non évaluée", "L’indice de qualité n’est pas disponible pour cette décision."];
  const limiting = quality?.limiting_factor;
  const weatherTrust = decision.weather_trust;
  const weatherDecision = decision.weather_decision;

  text("#night-date", dateLabel(decision.night_date));
  const pendingChoice = pendingIntentChoice(decision);
  const recommended = decision.target_decision_status === "recommended" || pendingChoice;
  const insufficient = decision.target_decision_status === "insufficient_evidence" && !pendingChoice;
  const noAcquisition = intentMode(decision) === "none";
  const intentUnavailable = intentMode(decision) === "unavailable";
  text("#target-label", pendingChoice ? "Acquisitions possibles" : recommended && !noAcquisition && !intentUnavailable ? "Cible prioritaire" : "Cible évaluée");
  text("#recommendation", pendingChoice ? "Choisissez votre prise de vue" : noAcquisition
    ? "Aucune acquisition recommandée cette nuit"
    : intentUnavailable ? "Prise de vue à confirmer"
    : recommended
    ? (labels.actions[decision.action] || "Session recommandée")
    : insufficient ? "Preuves insuffisantes" : "Cible non recommandée");
  text("#target-name", readableTargetName(decision.target) || "Cible à confirmer");
  text("#catalog-key", decision.target_common_name || (decision.catalog_key && decision.catalog_key !== decision.target ? decision.catalog_key : ""));
  text("#window-value", start && end ? `${start} — ${end}` : "À confirmer");
  text("#window-note", `Horaires : ${zone}${firstWindow?.reason ? " · Fenêtre productive principale" : ""}`);
  text("#duration-value", duration(actionableHours));
  text("#duration-title", appliedUiMode === "simple" ? "Temps disponible pour les photos" : "Durée productive");
  text("#duration-note", appliedUiMode === "simple" ? "Estimation pour cette séance" : "Durée de mission exploitable");
  const filterCopy = filterCardCopy(decision);
  text("#filter-value", filterCopy.value);
  text("#filter-note", filterCopy.note);
  text("#filter-detail", filterCopy.detail);
  text("#quality-score", qualityScore === null ? "—" : String(qualityScore));
  text("#quality-title", qualityCopy[0]);
  text("#quality-summary", qualityCopy[1]);
  text("#limiting-factor", limiting ? (labels.factors[limiting] || limiting.replaceAll("_", " ")) : "Aucun identifié");
  renderRecommendationConfidence(decision.recommendation_confidence);
  renderWeatherTrust(weatherTrust, weatherDecision, "classic");

  const circumference = 2 * Math.PI * 48;
  const progress = document.querySelector("#quality-progress");
  const visualScore = qualityScore === null ? 0 : Math.max(0, Math.min(100, qualityScore));
  progress.style.strokeDashoffset = String(circumference * (1 - visualScore / 100));

  const positives = (decision.explanation?.positives || []).map(reasonText);
  const information = (decision.explanation?.information || []).map(reasonText);
  const warnings = (decision.explanation?.warnings || []).map(reasonText);
  const risks = [...warnings.map(beginnerReason)];
  if (decision.dew_risk && String(decision.dew_risk.level).toLowerCase() !== "low") {
    const level = String(decision.dew_risk.level).toLowerCase();
    risks.push(`Rosée : risque ${labels.riskLevels[level] || level}`);
  }
  if (decision.postponement_risk) {
    risks.push(...(globalThis.NightMeritPresentation?.simulatedWeather(weatherTrust)
      ? ["Cet essai utilise une météo simulée : il ne permet pas d’évaluer le risque réel de devoir reporter la séance."]
      : (decision.postponement_risk.explanations || [])));
  }

  const evidenceMessage = insufficient
    ? "NightMerit ne dispose pas d’assez d’éléments fiables pour recommander cette cible pour cette session."
    : null;
  setList("#insights-list", [...(evidenceMessage ? [evidenceMessage] : []), ...positives, ...information], "Aucune explication supplémentaire disponible.");
  // Copy the supplied justification, without inferring selection from weather.
  const shortReason = [...(decision.explanation?.positives || []), ...(decision.explanation?.information || [])]
    .filter(reason => reason && (reason.title || reason.value))
    .map(reasonText).find(Boolean);
  text("#decision-reason", shortReason ? `Pourquoi : ${beginnerReason(shortReason)}` : "Pourquoi : non précisé");
  const warningCopy = [...warnings.map(beginnerReason)];
  if (weatherTrust?.freshness_status !== "fresh") warningCopy.unshift(
    weatherTrust?.freshness_status === "stale"
      ? "Données météo périmées : actualisez avant de démarrer."
      : "Fraîcheur météo non confirmée : vérifiez les données avant de démarrer.",
  );
  if (weatherTrust?.validation_status !== "validated" || !weatherDecision?.admissibility) {
    warningCopy.unshift("Confiance météo non confirmée : vérifiez les données avant de démarrer.");
  }
  if (!globalThis.NightMeritPresentation?.simulatedWeather(weatherTrust)
      && weatherDecision?.admissibility && weatherDecision.admissibility !== "admissible") {
    warningCopy.unshift(weatherDecision.presentation?.summary || "Conditions météo à vérifier avant de démarrer.");
  }
  if (decision.dew_risk && String(decision.dew_risk.level).toLowerCase() === "high") {
    warningCopy.push("Rosée : risque élevé. Si vous disposez d’un chauffage antibuée, activez-le et vérifiez l’absence de condensation sur l’optique avant les poses.");
  }
  if (insufficient) warningCopy.unshift(evidenceMessage);
  const warningElement = document.querySelector("#decision-warning");
  warningElement.textContent = [...new Set(warningCopy.filter(Boolean))].join(" ");
  warningElement.hidden = !warningElement.textContent;
  document.querySelectorAll("#decision [data-mode-disclosure]").forEach(element => {
    element.open = appliedUiMode === "pro";
  });
  setList("#risks-list", risks, "Aucun risque essentiel signalé.");
  renderIntentChoice(ui.primaryIntentChoice, decision, "primary-intent");
  const actionablePrimary = Boolean(
    decision.decision_id
    && decision.catalog_key
    && (decision.target_decision_status === "recommended" || pendingIntentChoice(decision))
  );
  ui.openMission.hidden = !actionablePrimary || ["none", "unavailable"].includes(intentMode(decision));
  ui.openMission.disabled = !actionablePrimary || !intentReady(ui.openMission);
  ui.openMission.dataset.acceptanceSource = "primary_recommendation";
  ui.openMission.dataset.catalogKey = decision.catalog_key || "";
  ui.openMission.dataset.decisionId = decision.decision_id || "";
  if (ui.addObservationDecision) ui.addObservationDecision.hidden = !decision.decision_id;
  renderAlternatives(decision);
  restoreAcceptanceControls();
  show("decision");
}

const customEquipmentFields = Object.freeze([
  ["optics_manufacturer", "#custom-optics-manufacturer", "text"],
  ["optics_model", "#custom-optics-model", "text"],
  ["focal_length_mm", "#custom-focal-length-mm", "number"],
  ["aperture_mm", "#custom-aperture-mm", "number"],
  ["f_ratio", "#custom-f-ratio", "number"],
  ["camera_manufacturer", "#custom-camera-manufacturer", "text"],
  ["camera_model", "#custom-camera-model", "text"],
  ["pixel_size_um", "#custom-pixel-size-um", "number"],
  ["sensor_width_px", "#custom-sensor-width-px", "number"],
  ["sensor_height_px", "#custom-sensor-height-px", "number"],
  ["monochrome", "#custom-monochrome", "boolean"],
]);

const configurationErrorSteps = Object.freeze({
  configuration_invalid_site: "site",
  location_timezone_unresolved: "site",
  configuration_invalid_bortle: "site",
  configuration_invalid_equipment: "equipment",
  configuration_invalid_custom_equipment: "equipment",
  configuration_invalid_project: "projects",
});

function copyProjects(projects) {
  return JSON.parse(JSON.stringify(projects || {}));
}

function draftFromConfiguration(configuration) {
  const active = (configuration.available_equipment || []).find(
    (equipment) => equipment.id === configuration.active_equipment_id,
  );
  let equipment = null;
  if (active?.kind === "custom") {
    equipment = {
      custom: Object.fromEntries(
        customEquipmentFields.map(([name]) => [name, active[name]]),
      ),
    };
  } else if (active) {
    equipment = { preset_id: active.id };
  }
  return {
    site: configuration.site ? { ...configuration.site } : null,
    equipment,
    projects: copyProjects(configuration.projects),
  };
}

function showFormError(message) {
  ui.formError.textContent = message || "";
  ui.formError.hidden = !message;
}

function renderPresetChoices() {
  const container = document.querySelector("#preset-equipment");
  container.replaceChildren();
  document.querySelector("#equipment-search").value = "";
  for (const choice of state.configuration?.preset_equipment || []) {
    const label = document.createElement("label");
    const radio = document.createElement("input");
    const copy = document.createElement("span");
    const name = document.createElement("strong");
    const details = document.createElement("small");
    label.className = "equipment-choice";
    radio.type = "radio";
    radio.name = "preset-equipment";
    radio.value = choice.id;
    radio.addEventListener("change", () => { showFormError(""); updateEquipmentSearch(); });
    name.textContent = choice.name;
    details.textContent = `${choice.optics_manufacturer} ${choice.optics_model} · ${choice.camera_manufacturer} ${choice.camera_model}`;
    copy.append(name, details);
    label.append(radio, copy);
    container.append(label);
  }
  updateEquipmentSearch();
}

function updateEquipmentSearch() {
  const normalize = value => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const terms = normalize(document.querySelector("#equipment-search").value).split(/\s+/).filter(Boolean);
  document.querySelector("#equipment-clear-search").hidden = document.querySelector("#equipment-search").value.length === 0;
  const choices = [...document.querySelectorAll("#preset-equipment .equipment-choice")];
  let visible = 0;
  for (const choice of choices) {
    const searchable = normalize(choice.textContent);
    choice.hidden = !terms.every(term => searchable.includes(term));
    if (!choice.hidden) visible++;
  }
  document.querySelector("#equipment-search-status").textContent = terms.length
    ? `${visible} ensemble${visible === 1 ? "" : "s"} trouvé${visible === 1 ? "" : "s"} dans les ${choices.length} configurations proposées par cette bêta.`
    : `${choices.length} ensembles proposés par cette bêta. Votre modèle peut être saisi séparément s’il n’est pas dans la liste.`;
  document.querySelector("#equipment-no-results").hidden = visible !== 0;
  const selected = choices.find(choice => choice.querySelector("input").checked);
  document.querySelector("#equipment-selection-summary").textContent = selected
    ? `Votre choix : ${selected.querySelector("strong").textContent}.${selected.hidden ? " Effacez la recherche pour le revoir ou choisissez un autre matériel." : ""}`
    : "Choisissez l’ensemble qui correspond à votre matériel pour continuer.";
}

// References only fill the local custom editor. They never select a preset or confirm filters.
let equipmentReferenceEntries = null;
let equipmentReferenceLoading = false;
const normalizeEquipmentReference = value => String(value).replace(/[αΑ]/g, "alpha").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

async function loadEquipmentReferences() {
  if (equipmentReferenceEntries) return renderEquipmentReferences();
  if (equipmentReferenceLoading) return;
  equipmentReferenceLoading = true;
  const status = document.querySelector("#equipment-reference-status");
  status.textContent = "Chargement du catalogue…";
  document.querySelector("#equipment-reference-retry").hidden = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch("/v1/equipment-references", {signal: controller.signal});
    if (!response.ok) throw new Error("catalogue_unavailable");
    const data = await response.json();
    if (data.schema_version !== 1 || !Array.isArray(data.entries)) throw new Error("invalid_catalogue");
    equipmentReferenceEntries = data.entries;
    renderEquipmentReferences();
  } catch (_) {
    status.textContent = "Le catalogue est indisponible. Votre saisie est conservée. Réessayez ou saisissez les références du fabricant dans « Saisir un autre matériel ».";
    document.querySelector("#equipment-reference-retry").hidden = false;
  } finally {
    clearTimeout(timeout);
    equipmentReferenceLoading = false;
  }
}

function renderEquipmentReferences() {
  if (!equipmentReferenceEntries) return;
  const category = document.querySelector("#equipment-reference-category").value;
  const terms = normalizeEquipmentReference(document.querySelector("#equipment-reference-query").value).trim().split(/\s+/).filter(Boolean);
  const entries = equipmentReferenceEntries.filter(entry => (category === "all" || entry.category === category)
    && terms.every(term => {
      const searchable = normalizeEquipmentReference([entry.manufacturer, entry.model, entry.variant, ...entry.aliases].join(" "));
      return searchable.includes(term) || searchable.replaceAll(" ", "").includes(term);
    }));
  const status = document.querySelector("#equipment-reference-status");
  status.textContent = `${entries.length} référence(s) trouvée(s) dans ce premier catalogue de ${equipmentReferenceEntries.length} références. `
    + (terms.includes("newton") ? "Newton désigne un type de télescope : vérifiez le modèle, le diamètre et le correcteur. " : "")
    + (entries.length ? "Ouvrez une fiche pour vérifier sa variante." : "Essayez la marque ou le modèle inscrit sur votre matériel, puis la saisie manuelle si nécessaire. Aucun modèle voisin n’est sélectionné.");
  const container = document.querySelector("#equipment-reference-results");
  container.replaceChildren();
  const labels = {focal_length_mm: "Focale (mm)", aperture_mm: "Ouverture (mm)", f_ratio: "Rapport focal",
    pixel_size_um: "Pixels (µm)", sensor_width_px: "Largeur (px)", sensor_height_px: "Hauteur (px)",
    monochrome: "Caméra monochrome", filter_type: "Type", format: "Format", fwhm_nm: "Largeur (nm)"};
  for (const entry of entries) {
    const card = document.createElement("details");
    card.className = "equipment-reference-card";
    card.dataset.referenceId = entry.id;
    const summary = document.createElement("summary");
    summary.textContent = `${entry.manufacturer} ${entry.model} · ${entry.variant}`;
    const badge = document.createElement("p");
    badge.className = "field-note";
    badge.textContent = "Référence documentée · Compatibilité pour une mission non vérifiée";
    const specs = document.createElement("p");
    specs.textContent = Object.entries(entry.specs).map(([key, value]) => `${labels[key]} : ${typeof value === "boolean" ? (value ? "oui" : "non") : String(value).replace(".", ",")}`).join(" · ");
    const notes = document.createElement("p");
    notes.textContent = entry.notes;
    const source = document.createElement("a");
    // Only HTTPS links from the validated local catalogue; no HTML from references.
    if (entry.source.url.startsWith("https://")) source.href = entry.source.url;
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    source.textContent = `${entry.source.title} (vérifié le ${entry.source.checked_on})`;
    card.append(summary, badge, specs, notes, source);
    if (entry.can_copy && entry.category !== "filter") {
      const label = document.createElement("label");
      label.className = "check-field equipment-reference-confirm";
      const check = document.createElement("input");
      check.type = "checkbox";
      const copy = document.createElement("span");
      copy.textContent = "Je confirme ce modèle exact et cette variante. Le report remplacera les champs de ce composant dans ma saisie personnalisée.";
      label.append(check, copy);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary-button";
      button.textContent = entry.category === "optics" ? "Reporter cette optique dans ma saisie" : "Reporter cette caméra dans ma saisie";
      button.disabled = true;
      check.addEventListener("change", () => { button.disabled = !check.checked; });
      button.addEventListener("click", () => {
        if (!check.checked) return;
        const component = entry.category === "optics" ? "optics" : "camera";
        document.querySelector(`#custom-${component}-manufacturer`).value = entry.manufacturer;
        document.querySelector(`#custom-${component}-model`).value = entry.model + (component === "optics" ? ` — ${entry.variant}` : "");
        for (const [key, value] of Object.entries(entry.specs)) {
          const input = document.querySelector(`#custom-${key.replaceAll("_", "-")}`);
          if (input) { if (typeof value === "boolean") input.checked = value; else input.value = value; }
        }
        document.querySelector('input[name="equipment-kind"][value="custom"]').checked = true;
        toggleEquipmentKind();
        document.querySelector("#equipment-reference-applied").textContent = `${entry.manufacturer} ${entry.model} reporté dans votre saisie, sans enregistrement. Vérifiez l’autre composant ci-dessous. Aucun filtre n’a été confirmé ; ce montage personnalisé n’est pas validé pour les missions de cette bêta.`;
        document.querySelector(`#custom-${component}-model`).focus();
      });
      card.append(label, button);
    } else {
      const explanation = document.createElement("p");
      explanation.className = "field-note";
      explanation.textContent = entry.category === "filter"
        ? "Cette fiche sert à identifier votre filtre. Rien n’est activé ici : confirmez sa référence exacte au choix du projet si elle est prise en charge."
        : "Données à vérifier : aucun report automatique. Utilisez la fiche du fabricant et la saisie manuelle.";
      card.append(explanation);
    }
    container.append(card);
  }
}

let simpleEquipmentPhase = "optics";
function renderSimpleEquipment() {
  const simple = appliedUiMode === "simple";
  const camera = simple && simpleEquipmentPhase === "camera";
  const step = document.querySelector("#equipment-step");
  step.dataset.choicePage = simple ? simpleEquipmentPhase : "advanced";
  text("#equipment-title", simple ? (camera ? "Quelle caméra utilisez-vous ?" : "Quel objectif ou télescope utilisez-vous ?") : "Avec quel matériel ?");
  text("#equipment-next", simple ? (camera ? "Continuer vers les filtres" : "Continuer vers la caméra") : "Continuer vers mon projet");
  text("#equipment-step .step-intro", simple ? (camera ? "Confirmez votre caméra. Seuls les ensembles pris en charge par cette bêta sont proposés." : "Choisissez votre optique. Vous choisirez la caméra sur l’écran suivant.") : "Retrouvez votre objectif ou télescope et votre caméra.");
  if (!camera) updateEquipmentSearch();
  const custom = document.querySelector('input[name="equipment-kind"]:checked')?.value === "custom";
  for (const choice of step.querySelectorAll(".equipment-choice")) {
    const id=choice.querySelector("input").value;
    const preset=(state.configuration?.preset_equipment || []).find(item=>item.id===id);
    if (!preset) continue;
    choice.querySelector("strong").textContent = simple ? (camera ? `${preset.camera_manufacturer} ${preset.camera_model}` : `${preset.optics_manufacturer} ${preset.optics_model}`) : preset.name;
    choice.querySelector("small").hidden = simple;
    if (camera) choice.hidden = !choice.querySelector("input").checked;
  }
  for (const label of step.querySelectorAll("#custom-equipment label")) {
    const input=label.querySelector("input");
    const isCamera=input && /camera|pixel|sensor|monochrome/.test(input.id);
    label.hidden=simple && (camera ? !isCamera : isCamera);
  }
  if (simple) {
    document.querySelector("#equipment-search").placeholder="Ex. Samyang, FRA400, C8…";
    text("#equipment-selection-summary", "");
    text("#equipment-search-status", "Choisissez votre modèle, ou saisissez un autre matériel.");
    step.querySelector(".eyebrow").textContent=camera ? "Configuration · 3/6 — Caméra" : "Configuration · 2/6 — Optique";
  } else step.querySelector(".eyebrow").textContent="Configuration initiale · 2/4 — Matériel";
  const back=step.querySelector("[data-back]");
  back.textContent=camera ? "Retour à l’optique" : "Retour";
}

function toggleEquipmentKind() {
  const kind = document.querySelector('input[name="equipment-kind"]:checked')?.value;
  document.querySelector("#equipment-search-panel").hidden = kind !== "preset";
  document.querySelector("#preset-equipment").hidden = kind !== "preset";
  document.querySelector("#custom-equipment").hidden = kind !== "custom";
  renderSimpleEquipment();
}

function progressEditorSnapshot(fieldOverride = null) {
  const editor = document.querySelector("#project-progress-editor");
  if (!state.progressEditor || editor.hidden || !editor.querySelector("#project-imaging-field")) return null;
  return JSON.stringify({
    field: fieldOverride ?? editor.querySelector("#project-imaging-field").value,
    intents: [...editor.querySelectorAll("fieldset[data-intent-id]")].map((section) => [
      section.dataset.intentId,
      ...[...section.querySelectorAll("input, select")].map((input) => input.value),
    ]),
  });
}

function confirmDiscardProjectProgress() {
  if (state.savingProjectProgress) return false;
  return progressEditorSnapshot() === state.progressEditorBaseline
    || window.confirm("Des modifications de l’avancement ne sont pas enregistrées. Les abandonner ?");
}

function advancedProjectProgressText(data) {
  const rows = data.intent_progress_breakdown || [];
  if (!rows.length) return "Avancement par filtre non renseigné ; ouvrez le projet pour le vérifier.";
  const duration = value => Number.isFinite(value) ? progressDuration(value) : "non renseigné";
  return rows.map(row => {
    const intent = (data.acquisition_intents || []).find(item => item.acquisition_intent_id === row.acquisition_intent_id);
    const target = (data.acquisition_intent_targets || []).find(item => item.acquisition_intent_id === row.acquisition_intent_id);
    const filter = intent?.filter_type === "Ha" ? "Hα" : intent?.filter_type || row.acquisition_intent_id;
    return `${filter} · Base antérieure : ${duration(row.base_seconds)} · Séances créditées : ${duration(Number.isFinite(row.credits_us) ? row.credits_us / 1000000 : null)} · Total acquis : ${duration(row.effective_total_seconds)}${target?.target_hours != null ? ` / ${target.target_hours} h` : " (objectif non renseigné)"}`;
  }).join(" ; ");
}

function projectRemovalNotice(message) {
  const notice = document.querySelector("#project-removal-status");
  if (notice) { notice.textContent = message; notice.hidden = !message; }
}

function projectRemovalButton(projectId, {restore = false, saved = true} = {}) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "secondary-button";
  button.textContent = restore ? "Remettre dans mes projets" : "Supprimer ce projet";
  button.disabled = !saved || Boolean(state.changingProjectVisibility);
  button.addEventListener("click", () => changeProjectVisibility(projectId, restore));
  return button;
}

function renderArchivedProjects() {
  const region = document.querySelector("#archived-projects");
  const list = document.querySelector("#archived-project-list");
  if (!region || !list) return;
  const ids = state.configuration?.archived_project_ids || [];
  region.hidden = !ids.length;
  list.replaceChildren();
  for (const id of ids) {
    const item = document.createElement("p");
    const name = document.createElement("span");
    name.textContent = `${readableTargetName(id)} · `;
    item.append(name, projectRemovalButton(id, {restore:true}));
    list.append(item);
  }
}

async function changeProjectVisibility(projectId, restore = false) {
  if (state.changingProjectVisibility || state.savingConfiguration || state.savingProjectProgress
      || guardUnresolvedAcceptance() || !confirmDiscardProjectProgress()) return;
  if (!configurationDraftMatchesSaved()) {
    projectRemovalNotice("Enregistrez d’abord vos modifications avant de supprimer ou de rétablir un projet.");
    return;
  }
  const name = readableTargetName(projectId);
  const question = restore
    ? `Remettre « ${name} » dans vos projets avec son avancement conservé ?`
    : `Supprimer « ${name} » de vos projets actifs ? Ses plans, séances et crédits restent conservés dans l’historique. Vous pourrez rétablir ce projet plus tard.`;
  if (!window.confirm(question)) return;
  state.changingProjectVisibility = true;
  const generation = beginConfigurationOperation();
  const revision = state.configuration.profile_revision;
  projectRemovalNotice(restore ? "Rétablissement en cours…" : "Suppression en cours…");
  try {
    let response;
    try {
      response = await fetch(`/v1/projects/${encodeURIComponent(projectId)}${restore ? "/restore" : ""}`, {
        method: restore ? "POST" : "DELETE", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({expected_revision:revision, confirmed:true}),
      });
      const payload = await response.json();
      if (!configurationOperationIsCurrent(generation)) return;
      if (!response.ok) throw new Error(response.status === 409 ? "conflict" : "refused");
      const ownsNavigation = configurationOwnsNavigation(generation);
      installCurrentConfiguration(payload, generation);
      if (ownsNavigation) {
        renderProjects(); setView("projects");
        projectRemovalNotice(restore ? "Projet rétabli avec son avancement conservé."
          : "Projet supprimé de la liste active. Ses plans, séances et crédits sont conservés.");
      }
    } catch (error) {
      if (!configurationOperationIsCurrent(generation) || !configurationOwnsNavigation(generation)) return;
      // A lost reply is not proof of failure: read the authoritative configuration.
      const read = await fetch("/v1/configuration");
      if (!read.ok) throw new Error("unreadable");
      const payload = await read.json();
      if (!configurationOperationIsCurrent(generation) || !configurationOwnsNavigation(generation)) return;
      installCurrentConfiguration(payload, generation);
      renderProjects(); setView("projects");
      const active = Object.hasOwn(payload.projects || {}, projectId);
      const archived = (payload.archived_project_ids || []).includes(projectId);
      const done = restore ? active && !archived : archived && !active;
      projectRemovalNotice(done
        ? (restore ? "Projet rétabli ; état confirmé après relecture." : "Projet supprimé de la liste active ; historique conservé, état confirmé après relecture.")
        : "L’opération n’est pas confirmée. Les données ont été relues ; vérifiez le projet avant de réessayer.");
    }
  } catch (_error) {
    if (configurationOperationIsCurrent(generation) && configurationOwnsNavigation(generation))
      projectRemovalNotice("Impossible de confirmer l’état du projet. Rouvrez Mes projets après reconnexion avant de réessayer.");
  } finally {
    finishConfigurationOperation(generation);
    state.changingProjectVisibility = false;
    if (state.view === "projects") renderProjects();
  }
}

function renderProjects() {
  if (!confirmDiscardProjectProgress()) return false;
  document.querySelector("#project-progress-editor").hidden = true;
  document.documentElement.dataset.progressOpen = "false";
  state.progressEditor = null;
  state.progressEditorBaseline = null;
  const projects = state.configurationDraft.projects || {};
  const generation = (state.advancedProjectsGeneration || 0) + 1;
  state.advancedProjectsGeneration = generation;
  const configuration = state.configuration;
  const entries = Object.entries(projects);
  const summary = document.querySelector("#existing-projects");
  const zeroProjects = document.querySelector("#zero-projects");
  const zeroProjectsControl = document.querySelector("#zero-projects-wrap");
  summary.replaceChildren();
  summary.hidden = !entries.length;
  zeroProjectsControl.hidden = Boolean(entries.length);
  if (entries.length) {
    const heading = document.createElement("p");
    heading.textContent = entries.some(([key]) => Object.hasOwn(state.configuration?.projects || {}, key))
      ? "Projets actuellement conservés" : "Projets à enregistrer";
    const explanation = document.createElement("p");
    explanation.textContent = "Vos projets existants sont conservés. Ouvrez un projet pour renseigner son avancement par intention d’acquisition. Changer votre site ou votre matériel ne les supprimera pas.";
    const list = document.createElement("ul");
    for (const [catalogKey, project] of entries) {
      const item = document.createElement("li");
      const label = document.createElement("div");
      const saved = Object.hasOwn(state.configuration?.projects || {}, catalogKey);
      const name = readableTargetName(catalogKey);
      label.textContent = saved ? `${name} · Lecture de l’avancement enregistré… `
        : `${name} · Base antérieure saisie : ${project.hours} h · Objectif : ${project.target_hours} h (brouillon à enregistrer) `;
      if (saved) fetch(`/v1/projects/${encodeURIComponent(catalogKey)}/progress`).then(async response => {
        if (!response.ok) throw new Error("progress unavailable");
        const data = await response.json();
        if (state.advancedProjectsGeneration !== generation || state.configuration !== configuration || !label.isConnected) return;
        label.textContent = name;
        const balance = createProjectBalance(data);
        if (balance) label.append(balance);
        const details = document.createElement("details");
        const title = document.createElement("summary"); title.textContent = "Détail des temps acquis";
        const breakdown = document.createElement("p"); breakdown.textContent = advancedProjectProgressText(data);
        details.append(title, breakdown); label.append(details);
      }).catch(() => {
        if (state.advancedProjectsGeneration === generation && state.configuration === configuration && label.isConnected) {
          label.textContent = `${name} · Avancement indisponible : ouvrez le projet ou réessayez. Vos données sont conservées. `;
        }
      });
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary-button";
      button.textContent = saved ? "Ouvrir" : "Enregistrer d’abord";
      button.disabled = !saved;
      button.addEventListener("click", () => openProjectProgress(catalogKey));
      const addPhotos = document.createElement("button");
      addPhotos.type = "button"; addPhotos.className = "secondary-button";
      addPhotos.textContent = "Ajouter mes photos conservées"; addPhotos.disabled = !saved;
      addPhotos.addEventListener("click", () => openPhotoAddition(catalogKey));
      item.append(label, button, addPhotos, projectRemovalButton(catalogKey, {saved}));
      list.append(item);
    }
    summary.append(heading, explanation, list);
    zeroProjects.checked = false;
    zeroProjects.disabled = true;
  } else {
    zeroProjects.checked = true;
    zeroProjects.disabled = true;
  }
  if (typeof renderSimpleProjects === "function") renderSimpleProjects(entries);
  renderArchivedProjects();
  return true;
}

function loadProjectTemplates() {
  if (state.projectTemplatesRequest) return state.projectTemplatesRequest;
  const operation = loadProjectTemplatesOnce();
  state.projectTemplatesRequest = operation;
  operation.finally(() => { if (state.projectTemplatesRequest === operation) state.projectTemplatesRequest = null; });
  return operation;
}

async function loadProjectTemplatesOnce() {
  state.projectTemplatesLoading = true;
  const button = document.querySelector("#project-templates-load");
  const feedback = document.querySelector("#project-create-feedback");
  button.disabled = true;
  feedback.classList?.remove("error", "confirmation-success");
  feedback.textContent = "Chargement des cibles prises en charge…";
  try {
    const response = await fetch("/v1/project-templates");
    if (!response.ok) throw new Error("templates unavailable");
    const templates = await response.json();
    if (!Array.isArray(templates)) throw new Error("invalid templates");
    state.projectTemplates = templates;
    const select = document.querySelector("#project-template");
    select.replaceChildren(new Option("Choisir une cible", ""));
    for (const template of templates) {
      select.append(new Option(template.catalog_key === "NorthAmerica" ? readableTargetName(template.catalog_key) : template.display_name, template.catalog_key));
    }
    document.querySelector("#project-create-fields").hidden = !templates.length;
    if (templates.length === 1) {
      select.value = templates[0].catalog_key;
      renderNewProjectIntents();
    }
    button.hidden = Boolean(templates.length);
    feedback.textContent = templates.length
      ? "Seules les cibles disposant de données de mission complètes sont proposées dans cette bêta."
      : "Aucune cible ne dispose encore des données nécessaires dans cette version.";
  } catch (_error) {
    feedback.classList?.add("error");
    feedback.textContent = "Les cibles ne peuvent pas être chargées. Vos réglages sont conservés ; réessayez.";
  } finally {
    state.projectTemplatesLoading = false;
    button.disabled = false;
  }
}

// Replace a draft and invalidate its start-state choices before any UI rendering.
function setConfigurationDraft(draft) {
  if (state.configurationDraft === draft) return;
  state.configurationDraft = draft;
  state.projectEmptyConfirmationDraft = draft;
  state.projectEmptyConfirmations = new Map();
  state.projectEmptyConfirmationKey = null;
  document.querySelector("#project-new-empty").checked = false;
}

// Keep explicit start-state consent in this draft, scoped to its target.
// A new draft or a successfully created project must not inherit old consent.
function restoreNewProjectEmptyConfirmation(key) {
  const control = document.querySelector("#project-new-empty");
  if (state.projectEmptyConfirmationDraft !== state.configurationDraft) {
    state.projectEmptyConfirmationDraft = state.configurationDraft;
    state.projectEmptyConfirmations = new Map();
  } else if (state.projectEmptyConfirmationKey) {
    state.projectEmptyConfirmations.set(state.projectEmptyConfirmationKey, control.checked === true);
  }
  state.projectEmptyConfirmationKey = key || null;
  control.checked = Boolean(key && state.projectEmptyConfirmations.get(key) === true);
}

function consumeNewProjectEmptyConfirmation(key) {
  state.projectEmptyConfirmations?.delete(key);
  if (state.projectEmptyConfirmationKey === key) {
    state.projectEmptyConfirmationKey = null;
    document.querySelector("#project-new-empty").checked = false;
  }
}

function renderNewProjectIntents() {
  const key = document.querySelector("#project-template").value;
  const template = state.projectTemplates?.find(item => item.catalog_key === key);
  const container = document.querySelector("#project-new-intents");
  container.replaceChildren();
  const guidance = document.querySelector("#project-target-guidance");
  guidance.textContent = template?.guidance?.summary || "";
  guidance.hidden = !guidance.textContent;
  restoreNewProjectEmptyConfirmation(template?.catalog_key);
  const equipmentId = state.configurationDraft.equipment?.preset_id;
  state.projectCreationEquipmentId = equipmentId;
  for (const intent of template?.acquisition_intents || []) {
    const filters = intent.supported_filters.filter(item => item.equipment_id === equipmentId);
    const row = document.createElement("fieldset");
    row.dataset.newIntentId = intent.acquisition_intent_id;
    const legend = document.createElement("legend");
    legend.textContent = intent.label;
    row.append(legend);
    if (intent.guidance) {
      const difficulty = document.createElement("p");
      difficulty.className = "target-difficulty";
      difficulty.textContent = intent.guidance.difficulty;
      const purpose = document.createElement("p");
      purpose.textContent = intent.guidance.purpose;
      const details = document.createElement("details");
      details.className = "target-choice-help";
      const summary = document.createElement("summary");
      summary.textContent = "Conseils pour cette cible";
      const advice = document.createElement("p");
      advice.textContent = intent.guidance.advice;
      const duration = document.createElement("p");
      duration.textContent = "Combien d’heures prévoir ? Cette bêta ne dispose pas encore d’une estimation fiable pour votre matériel et votre ciel. Choisissez un objectif total que vous pourrez ajuster après vos premières images. Le minimum de 1 h du formulaire ne garantit pas un résultat visible.";
      details.append(summary, advice, duration);
      // Only curated help is linked; never turn arbitrary template data into a URL.
      if (["https://science.nasa.gov/", "https://esahubble.org/", "https://www.eso.org/"].some(prefix => template.guidance?.source_url?.startsWith(prefix))) {
        const source = document.createElement("a");
        source.href = template.guidance.source_url;
        source.textContent = template.guidance.source_label;
        source.target = "_blank";
        source.rel = "noopener noreferrer";
        details.append(source);
      }
      row.append(difficulty, purpose, details);
    }
    const confirmation = document.createElement("label");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.disabled = filters.length !== 1;
    const copy = document.createElement("span");
    copy.textContent = filters.length === 1
      ? `Je veux photographier avec ce filtre et je confirme le posséder : ${filters[0].label} (${filters[0].fwhm_nm} nm).`
      : "Cette bêta ne dispose pas d’un filtre précisément compatible avec le matériel choisi. Ne changez pas votre matériel pour contourner cette limite.";
    confirmation.append(check, copy);
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "number"; input.min = "1"; input.step = "any";
    input.dataset.targetHours = "true";
    label.className = "field";
    label.append(document.createTextNode("Temps de pose total souhaité avec ce filtre (heures, au moins 1 h)"), input);
    const note = document.createElement("small");
    note.textContent = "Sur toutes vos nuits réunies. Ce n’est pas votre disponibilité de ce soir.";
    label.append(note);
    row.dataset.intentSelected = "false";
    check.addEventListener("change", () => {row.dataset.intentSelected = String(check.checked);});
    label.classList.add("new-intent-goal");
    row.append(confirmation, label);
    if (typeof addProjectGoalGuidance === "function") addProjectGoalGuidance(row, intent, label, input);
    container.append(row);
  }
}

function newProjectFromInputs(template, entries, emptyConfirmed, existingProjects, initialImages = null) {
  if (!template) throw new Error("Choisissez une cible à photographier.");
  if (Object.hasOwn(existingProjects, template.catalog_key)) {
    throw new Error("Ce projet existe déjà. Ouvrez-le pour modifier son avancement ; il ne sera pas remplacé.");
  }
  if (!emptyConfirmed && !initialImages?.confirmed) throw new Error("Confirmez le départ sans images ou vérifiez vos images déjà acquises.");
  if (emptyConfirmed && initialImages) throw new Error("Choisissez un seul état de départ pour ce projet.");
  const targets = [];
  for (const entry of entries.filter(item => item.selected)) {
    const hours = Number(entry.hours);
    const intent = template.acquisition_intents.find(item => item.acquisition_intent_id === entry.id);
    const equipmentId = state.configurationDraft.equipment?.preset_id;
    if (!intent || intent.supported_filters.filter(item => item.equipment_id === equipmentId).length !== 1) {
      throw new Error("Le filtre précis n’est pas pris en charge pour votre matériel.");
    }
    if (!Number.isFinite(hours) || hours < 1) throw new Error("Indiquez un objectif de pose d’au moins 1 heure pour chaque filtre choisi.");
    targets.push({ acquisition_intent_id: entry.id, target_hours: hours });
  }
  if (!targets.length) throw new Error("Choisissez au moins une prise de vue avec un filtre que vous possédez.");
  const total = targets.reduce((sum, item) => sum + item.target_hours, 0);
  if (!Number.isFinite(total)) throw new Error("L’objectif total de pose est trop grand.");
  let progress = targets.map(item => ({ acquisition_intent_id: item.acquisition_intent_id, acquired_duration_manual: 0 }));
  let acquiredSeconds = 0;
  if (initialImages) {
    if (!initialImages.confirmed || !Array.isArray(initialImages.progress) || initialImages.progress.length !== targets.length) throw new Error("Vérifiez les images de chaque filtre choisi.");
    const seen = new Set();
    progress = initialImages.progress.map(item => {
      const id = item.acquisition_intent_id, frames = item.acquired_frames, seconds = item.exposure_seconds;
      if (!targets.some(target => target.acquisition_intent_id === id) || seen.has(id)) throw new Error("Les images ne correspondent pas aux filtres choisis.");
      seen.add(id);
      if (!Number.isSafeInteger(frames) || frames < 1 || !Number.isFinite(seconds) || seconds <= 0 || !Number.isFinite(frames * seconds) || frames * seconds > Number.MAX_SAFE_INTEGER / 1000000) throw new Error("Indiquez un nombre entier de clichés et une durée positive, dans les limites prises en charge.");
      acquiredSeconds += frames * seconds;
      return { acquisition_intent_id: id, acquired_frames: frames, exposure_seconds: seconds };
    });
  }
  return { hours: acquiredSeconds / 3600, target_hours: total, imaging_field_id: template.imaging_field_id,
    acquisition_intent_targets: targets, acquisition_intent_progress: progress };
}

function addNewProject() {
  if (state.savingConfiguration) return;
  const feedback = document.querySelector("#project-create-feedback");
  feedback.classList?.remove("error", "confirmation-success");
  try {
    if (!confirmDiscardProjectProgress()) return;
    const key = document.querySelector("#project-template").value;
    const template = state.projectTemplates?.find(item => item.catalog_key === key);
    const entries = [...document.querySelectorAll("fieldset[data-new-intent-id]")].map(row => ({
      id: row.dataset.newIntentId, selected: row.querySelector('input[type="checkbox"]').checked,
      hours: row.querySelector('input[data-target-hours]').value,
    }));
    const projects = state.configurationDraft.projects || {};
    const project = newProjectFromInputs(template, entries,
      document.querySelector("#project-new-empty").checked, projects,
      typeof readInitialProjectImages === "function" ? readInitialProjectImages() : null);
    state.configurationDraft.projects = { ...projects, [key]: project };
    state.selectedProjectId = key;
    consumeNewProjectEmptyConfirmation(key);
    renderProjects();
    document.querySelector("#project-create").open = false;
    feedback.textContent = project.hours > 0
      ? "Projet ajouté au brouillon avec vos images antérieures. Enregistrez pour conserver ce choix."
      : "Projet ajouté au brouillon. Enregistrez pour conserver ce choix. Aucun temps de pose n’a été crédité.";
    if (appliedUiMode === "simple") saveConfiguration();
  } catch (error) {
    feedback.classList?.add("error");
    feedback.textContent = error.message;
  }
}

function progressDuration(seconds) {
  if (seconds === null) return "non renseigné";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours} h ${String(minutes).padStart(2, "0")}`;
}

function progressInput(label, value, field, type = "number") {
  const wrapper = document.createElement("label");
  wrapper.textContent = label;
  const input = document.createElement("input");
  input.type = type;
  input.min = field === "exposure_seconds" || field === "target_hours" ? "0.000001" : "0";
  input.step = field === "acquired_frames" ? "1" : "any";
  input.value = value ?? "";
  input.dataset.field = field;
  wrapper.append(input);
  return wrapper;
}

function valueWithWholeUnits(value, wholeUnits, unitsPerWhole) {
  if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(wholeUnits) || wholeUnits < 0) return NaN;
  // Work with the decimal value received from JSON, not a binary remainder.
  const decimal = value => {
    const [coefficient, exponent = "0"] = String(value).toLowerCase().split("e");
    const [integer, fraction = ""] = coefficient.split(".");
    let units = BigInt(integer + fraction), scale = fraction.length - Number(exponent);
    if (scale < 0) { units *= 10n ** BigInt(-scale); scale = 0; }
    return {units, scale};
  };
  const source = decimal(value), factor = 10n ** BigInt(source.scale);
  const size = BigInt(unitsPerWhole) * factor;
  const units = BigInt(wholeUnits) * size + source.units % size;
  const digits = String(units).padStart(source.scale + 1, "0");
  const result = Number(source.scale ? `${digits.slice(0, -source.scale)}.${digits.slice(-source.scale)}` : digits);
  if (!Number.isFinite(result)) return NaN;
  const restored = decimal(result);
  // The numeric API cannot represent every decimal after a large hour change.
  // Refuse a lossy edit instead of silently changing the fractional seconds.
  return restored.units * factor === units * 10n ** BigInt(restored.scale) ? result : NaN;
}

function durationWithWholeHours(seconds, wholeHours) {
  return valueWithWholeUnits(seconds, wholeHours, 3600);
}

function projectGoalInput(targetHours) {
  const wrapper = document.createElement("fieldset");
  wrapper.dataset.goalDuration = "true";
  const legend = document.createElement("legend");
  legend.textContent = "Objectif total sur plusieurs nuits";
  // Preserve the exact stored value until the user edits the visible duration.
  const canonical = document.createElement("input");
  canonical.type = "hidden"; canonical.dataset.field = "target_hours";
  canonical.value = targetHours ?? "";
  const known = Number.isFinite(targetHours) && targetHours > 0;
  const whole = known ? Math.floor(targetHours) : "";
  const remainder = known ? Math.min(59.999999, Number(((targetHours - whole) * 60).toFixed(6))) : "";
  const hours = progressInput("Heures ", whole, "goal_hours");
  const minutes = progressInput("Minutes ", remainder, "goal_minutes");
  const h = hours.querySelector("input"), m = minutes.querySelector("input");
  h.step = "1"; m.max = "59.999999";
  const precisionNote = document.createElement("p");
  precisionNote.role = "alert"; precisionNote.className = "error";
  precisionNote.textContent = "Ces heures feraient perdre de la précision à l’objectif. Sa valeur enregistrée est conservée ; choisissez d’autres heures ou annulez.";
  precisionNote.hidden = true;
  const update = () => {
    const hv = Number(h.value), mv = Number(m.value);
    const valid = h.value !== "" && m.value !== "" && Number.isInteger(hv) && hv >= 0
      && Number.isFinite(mv) && mv >= 0 && mv < 60;
    const next = valid ? known && mv === remainder
      ? hv === whole ? targetHours : valueWithWholeUnits(targetHours, hv, 1)
      : hv + mv / 60 : NaN;
    const precisionLoss = valid && !Number.isFinite(next);
    canonical.dataset.precisionLoss = precisionLoss ? "true" : "false";
    precisionNote.hidden = !precisionLoss;
    canonical.value = h.value === "" && m.value === "" ? ""
      : precisionLoss ? targetHours : valid ? next : "NaN";
    canonical.dispatchEvent(new Event("input", {bubbles: true}));
  };
  h.addEventListener("input", update); m.addEventListener("input", update);
  const fields = document.createElement("div"); fields.className = "form-grid two-columns";
  fields.append(hours, minutes); wrapper.append(legend, canonical, fields, precisionNote);
  return wrapper;
}

async function openProjectProgress(projectId, { discardConfirmed = false, discoveryIntentId = null } = {}) {
  if (!discardConfirmed && !confirmDiscardProjectProgress()) return;
  const editor = document.querySelector("#project-progress-editor");
  editor.hidden = false;
  document.documentElement.dataset.progressOpen = "true";
  const simpleList = document.querySelector("#simple-projects");
  if (simpleList) simpleList.hidden = true;
  editor.textContent = "Chargement du projet…";
  const generation = (state.progressEditorGeneration || 0) + 1;
  state.progressEditorGeneration = generation;
  state.progressEditor = null;
  state.progressEditorBaseline = null;
  try {
    const response = await fetch(`/v1/projects/${encodeURIComponent(projectId)}/progress`);
    if (!response.ok) throw new Error("load failed");
    const data = await response.json();
    if (generation !== state.progressEditorGeneration || state.view !== "projects") return;
    state.progressEditor = data;
    state.progressDiscoveryIntentId = discoveryIntentId;
    renderProjectProgressEditor();
    if (discoveryIntentId) {
      const row = [...editor.querySelectorAll("fieldset[data-intent-id]")].find(item => item.dataset.intentId === discoveryIntentId);
      row?.querySelector('input[data-field="target_hours"]')?.focus();
    }
  } catch (_error) {
    if (generation === state.progressEditorGeneration && state.view === "projects") editor.textContent = "Le projet ne peut pas être ouvert. Réessayez.";
  }
}

function renderProjectProgressEditor(message = "") {
  const data = state.progressEditor;
  const editor = document.querySelector("#project-progress-editor");
  editor.replaceChildren();
  const heading = document.createElement("h3");
  heading.textContent = `Modifier mon projet : ${readableTargetName(data.project_id)}`;
  const feedback = document.createElement("p");
  feedback.className = "project-progress-feedback feedback-message";
  feedback.classList?.toggle("confirmation-success", Boolean(message));
  feedback.textContent = message;
  const fieldLabel = document.createElement("label");
  fieldLabel.textContent = "Champ d’imagerie ";
  const fieldSelect = document.createElement("select");
  fieldSelect.id = "project-imaging-field";
  const unknown = document.createElement("option");
  unknown.value = "";
  unknown.textContent = "Choisir explicitement un champ";
  fieldSelect.append(unknown);
  for (const field of data.imaging_fields) {
    const option = document.createElement("option");
    option.value = field.imaging_field_id;
    option.textContent = field.display_name;
    fieldSelect.append(option);
  }
  fieldSelect.value = data.imaging_field_id || "";
  const credited = new Set((data.intent_progress_breakdown || [])
    .filter((item) => item.credits_us > 0).map((item) => item.acquisition_intent_id));
  if (credited.size) {
    fieldSelect.disabled = true;
    const note = document.createElement("p");
    note.textContent = "Ce champ contient des crédits d’exécution : le champ et leurs bases historiques sont verrouillés.";
    fieldLabel.append(note);
  }
  fieldLabel.append(fieldSelect);
  const intents = document.createElement("div");
  intents.id = "project-intents";
  const renderIntents = () => {
    intents.replaceChildren();
    const selected = data.imaging_fields.find((field) => field.imaging_field_id === fieldSelect.value);
    if (!selected) {
      intents.textContent = "Choisissez un champ pour voir ses intentions d’acquisition.";
      return;
    }
    for (const intent of selected.acquisition_intents) {
      const id = intent.acquisition_intent_id;
      const progress = (data.acquisition_intent_progress || []).find((item) => item.acquisition_intent_id === id);
      const target = (data.acquisition_intent_targets || []).find((item) => item.acquisition_intent_id === id);
      const section = document.createElement("fieldset");
      section.dataset.intentId = id;
      const legend = document.createElement("legend");
      legend.textContent = `Filtre ${intent.filter_type === "Ha" ? "Hα" : intent.filter_type}`;
      legend.dataset.simpleText = legend.textContent;
      legend.dataset.proText = `${id} · ${intent.filter_type}`;
      if (appliedUiMode === "pro") legend.textContent = legend.dataset.proText;
      if (!target && !progress && data.acquisition_intent_targets?.length && id !== state.progressDiscoveryIntentId) section.dataset.proOnly = "true";
      if (id === state.progressDiscoveryIntentId && !target) {
        const note = document.createElement("p");
        note.textContent = "Filtre choisi dans la recherche : indiquez son objectif et son avancement de départ, puis enregistrez. Les autres filtres du projet sont conservés.";
        section.append(note);
      }
      const mode = document.createElement("select");
      mode.dataset.field = "mode";
      for (const [value, label] of [["unknown", "non renseigné"], ["detailed", "Poses × secondes"], ["manual", "Durée manuelle (secondes)"]]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        mode.append(option);
      }
      mode.value = progress?.acquired_frames !== undefined ? "detailed"
        : progress?.acquired_duration_manual !== undefined ? "manual" : "unknown";
      const frames = progressInput("Poses acquises ", progress?.acquired_frames, "acquired_frames");
      const exposure = progressInput("Secondes par pose ", progress?.exposure_seconds, "exposure_seconds");
      const manual = progressInput("Durée acquise (secondes) ", progress?.acquired_duration_manual, "acquired_duration_manual");
      const hours = projectGoalInput(target?.target_hours);
      const goalSummary = document.createElement("p");
      goalSummary.dataset.proOnly = "true";
      const updateGoalSummary = () => {goalSummary.textContent = hours.querySelector("input").value !== "" ? `Votre objectif total : ${progressDuration(Number(hours.querySelector("input").value) * 3600)}, sur une ou plusieurs nuits.` : "Indiquez votre objectif total pour ce filtre.";};
      hours.querySelector("input").addEventListener("input", updateGoalSummary);
      updateGoalSummary();
      const computed = document.createElement("output");
      const update = () => {
        frames.hidden = exposure.hidden = mode.value !== "detailed";
        manual.hidden = mode.value !== "manual";
        const count = Number(frames.querySelector("input").value);
        const seconds = Number(exposure.querySelector("input").value);
        const duration = Number(manual.querySelector("input").value);
        const known = mode.value === "detailed"
          ? frames.querySelector("input").value !== "" && exposure.querySelector("input").value !== "" && Number.isFinite(count * seconds)
          : mode.value === "manual" && manual.querySelector("input").value !== "" && Number.isFinite(duration);
        computed.textContent = `Durée calculée : ${progressDuration(known ? mode.value === "detailed" ? count * seconds : duration : null)}`;
      };
      mode.addEventListener("change", update);
      for (const input of [frames, exposure, manual]) input.querySelector("input").addEventListener("input", update);
      section.append(legend, goalSummary, mode, frames, exposure, manual, hours, computed);
      if (typeof addSimpleDurationFields === "function") addSimpleDurationFields(section, mode, manual, update, credited.has(id), [mode, frames, exposure, manual, computed]);
      if (credited.has(id)) {
        mode.disabled = true;
        for (const input of [frames, exposure, manual]) input.querySelector("input").disabled = true;
        const note = document.createElement("p");
        note.textContent = "Base verrouillée après crédit d’exécution ; l’objectif reste modifiable.";
        note.dataset.proOnly = "true";
        section.append(note);
      }
      intents.append(section);
      update();
    }
  };
  let displayedField = fieldSelect.value;
  fieldSelect.addEventListener("change", () => {
    const selected = data.imaging_fields.find((item) => item.imaging_field_id === fieldSelect.value);
    const validIds = new Set(selected?.acquisition_intents.map((intent) => intent.acquisition_intent_id) || []);
    const removed = [...(data.acquisition_intent_progress || []), ...(data.acquisition_intent_targets || [])]
      .filter((item) => !validIds.has(item.acquisition_intent_id))
      .map((item) => item.acquisition_intent_id);
    const edited = progressEditorSnapshot(displayedField) !== state.progressEditorBaseline;
    if ((edited || removed.length) && !window.confirm(
      `${edited ? "Les modifications non enregistrées seront abandonnées. " : ""}`
      + `${removed.length ? `Changer de champ supprimera l’avancement et les objectifs des intentions incompatibles (${[...new Set(removed)].join(", ")}) à l’enregistrement. ` : ""}`
      + "Continuer ?",
    )) {
      fieldSelect.value = displayedField;
      return;
    }
    displayedField = fieldSelect.value;
    renderIntents();
  });
  const save = document.createElement("button");
  save.type = "button";
  save.className = "primary-button";
  save.textContent = "Enregistrer les modifications";
  save.addEventListener("click", saveProjectProgress);
  if (data.imaging_field_id) fieldLabel.dataset.proOnly = "true";
  const baselineHelp = document.createElement("p");
  baselineHelp.dataset.simpleText = "Modifiez ici le temps de pose total que vous souhaitez accumuler, sur une ou plusieurs nuits.";
  baselineHelp.dataset.proText = "L’objectif est le temps total souhaité sur toutes vos nuits. Le temps de départ exclut les sessions déjà ajoutées par NightMerit. Pour ajouter une session, ouvrez sa mission depuis Mes projets.";
  baselineHelp.textContent = baselineHelp.dataset[appliedUiMode === "pro" ? "proText" : "simpleText"];
  const back = document.createElement("button");
  back.type = "button"; back.className = "secondary-button"; back.textContent = "Retour à mes projets";
  back.addEventListener("click", () => { if (typeof navigateGuidedProjects === "function") navigateGuidedProjects(); });
  const prepare = document.createElement("button");
  prepare.type = "button";
  prepare.className = "primary-button";
  prepare.dataset.simpleOnly = "true";
  prepare.textContent = "Préparer une séance sur ce projet";
  prepare.hidden = !message;
  prepare.addEventListener("click", () => prepareGuidedSession({projectId: data.project_id}));
  // A new edit requires another successful save before offering the next step.
  const invalidateNextStep = () => {
    prepare.hidden = true;
    save.className = "primary-button";
  };
  editor.oninput = invalidateNextStep;
  editor.onchange = invalidateNextStep;
  if (message && appliedUiMode === "simple") save.className = "secondary-button";
  editor.append(heading, feedback, prepare, baselineHelp, fieldLabel, intents, save, back);
  renderIntents();
  state.progressEditorBaseline = progressEditorSnapshot();
  if (message && appliedUiMode === "simple") prepare.focus();
}

async function saveProjectProgress() {
  if (state.savingProjectProgress) return;
  const data = state.progressEditor;
  const editor = document.querySelector("#project-progress-editor");
  const feedback = editor.querySelector(".project-progress-feedback");
  const configuration = state.configuration;
  feedback.classList?.remove("confirmation-success");
  feedback.classList?.add("error");
  if (!data || data.profile_revision !== configuration?.profile_revision) {
    feedback.textContent = "La configuration a changé. Rechargez la page avant d’enregistrer ; votre saisie n’a pas été envoyée.";
    return;
  }
  const field = editor.querySelector("#project-imaging-field").value;
  if (!field) {
    feedback.textContent = "Choisissez un champ d’imagerie.";
    return;
  }
  const progress = [];
  const targets = [];
  for (const section of editor.querySelectorAll("fieldset[data-intent-id]")) {
    const id = section.dataset.intentId;
    const value = (name) => section.querySelector(`[data-field="${name}"]`).value;
    const mode = value("mode");
    if (mode === "detailed") {
      const frames = Number(value("acquired_frames"));
      const seconds = Number(value("exposure_seconds"));
      if (value("acquired_frames") === "") {
        feedback.textContent = "Indiquez le nombre de poses déjà réalisées. Si vous n’avez pas encore commencé, saisissez 0.";
        return;
      }
      if (!Number.isInteger(frames) || frames < 0) {
        feedback.textContent = "Indiquez un nombre entier de poses, égal ou supérieur à 0.";
        return;
      }
      if (value("exposure_seconds") === "" || !Number.isFinite(seconds) || seconds <= 0) {
        feedback.textContent = "Indiquez la durée d’une pose en secondes, strictement supérieure à 0.";
        return;
      }
      progress.push({ acquisition_intent_id: id, acquired_frames: frames, exposure_seconds: seconds });
    } else if (mode === "manual") {
      if (section.dataset.durationPrecisionLoss === "true") {
        feedback.textContent = "Ces heures feraient perdre de la précision aux fractions de seconde. Aucune modification enregistrée ; choisissez d’autres heures ou annulez.";
        return;
      }
      const duration = Number(value("acquired_duration_manual"));
      if (value("acquired_duration_manual") === "" || !Number.isFinite(duration) || duration < 0) {
        feedback.textContent = `Corrigez la durée de ${id}.`;
        return;
      }
      progress.push({ acquisition_intent_id: id, acquired_duration_manual: duration });
    }
    if (value("target_hours") !== "") {
      if (section.querySelector('[data-field="target_hours"]').dataset.precisionLoss === "true") {
        feedback.textContent = "Ces heures feraient perdre de la précision à l’objectif. Aucune modification enregistrée ; choisissez d’autres heures ou annulez.";
        return;
      }
      const targetHours = Number(value("target_hours"));
      if (!Number.isFinite(targetHours) || targetHours <= 0) {
        feedback.textContent = `Corrigez l’objectif de ${id}.`;
        return;
      }
      targets.push({ acquisition_intent_id: id, target_hours: targetHours });
    }
  }
  const body = { expected_revision: data.profile_revision, imaging_field_id: field,
    acquisition_intent_progress: progress, acquisition_intent_targets: targets };
  feedback.classList?.remove("error", "confirmation-success");
  feedback.textContent = "Enregistrement des modifications en cours…";
  state.savingProjectProgress = true;
  const controlsBeforeSave = [...editor.querySelectorAll("input, select, button")].map(control => [control, control.disabled]);
  controlsBeforeSave.forEach(([control]) => {control.disabled = true;});
  try {
    const response = await fetch(`/v1/projects/${encodeURIComponent(data.project_id)}/progress`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    if (response.status === 409) {
      const detail = (await response.json()).detail || {};
      feedback.classList?.add("error");
      if (String(detail.code || "").startsWith("intent_progress_")) {
        feedback.textContent = "Crédit d’exécution présent : cette base ou ce champ ne peut plus être modifié. Rechargez le projet pour voir les dernières valeurs.";
        return;
      }
      if (!confirmDiscardProjectProgress()) {
        feedback.textContent = "Le projet a changé. Votre saisie est conservée ; rechargez le projet avant de réessayer.";
        return;
      }
      await openProjectProgress(data.project_id, { discardConfirmed: true });
      state.progressEditor && (document.querySelector(".project-progress-feedback").textContent =
        "Le projet a changé. Les dernières valeurs ont été rechargées ; vérifiez-les avant de réenregistrer.");
      return;
    }
    if (!response.ok) throw new Error("save failed");
    const saved = await response.json();
    if (state.configuration !== configuration || state.progressEditor !== data) return;
    state.progressEditor = saved;
    state.configuration.profile_revision = state.progressEditor.profile_revision;
    const project = state.configuration.projects[data.project_id];
    project.imaging_field_id = field;
    project.acquisition_intent_progress = progress;
    project.acquisition_intent_targets = targets;
    state.configurationDraft.projects[data.project_id] = structuredClone(project);
    renderProjectProgressEditor("Modifications du projet enregistrées.");

  } catch (_error) {
    feedback.classList?.add("error");
    feedback.textContent = "L’avancement n’a pas pu être enregistré. Vérifiez les valeurs et réessayez.";
  } finally {
    state.savingProjectProgress = false;
    controlsBeforeSave.forEach(([control, disabled]) => {if (control.isConnected) control.disabled = disabled;});
  }
}

// Guided presentation uses the same live controls and canonical progress reads.
function updateGuidedPresentation() {
  updateSelectedProjectContext();
  const simple = appliedUiMode === "simple";
  const view = state.view;
  const configured = Boolean(state.configuration?.configured);
  const observationsNav = document.querySelector("#saved-observations-open");
  if (observationsNav) observationsNav.hidden = !configured;
  const nav = document.querySelector("#main-navigation");
  if (nav) nav.hidden = !configured || (state.guidedInitialConfiguration && view === "availability") || ["site", "equipment", "review", "loading_configuration", "configuration_error", "unresolved_acceptance"].includes(view);
  document.querySelector("#nav-tonight")?.setAttribute("aria-current", view === "availability" || view === "recommendation" ? "page" : "false");
  document.querySelector("#nav-projects")?.setAttribute("aria-current", view === "projects" ? "page" : "false");
  document.documentElement.dataset.guidedView = view;
  document.documentElement.dataset.guidedInitial = String(Boolean(state.guidedInitialConfiguration));
  const recheck = state.missionRecheck && state.missionRecheck.projectId === state.selectedProjectId && !state.discoveryMode;
  document.querySelector("#availability-title").textContent = recheck
    ? "Vérifier les conditions de ma mission" : "Quand êtes-vous disponible ce soir ?";
  document.querySelector("#availability-intro").textContent = recheck
    ? "Les horaires de votre mission sont déjà renseignés ci-dessous."
    : "NightMerit utilisera uniquement la plage que vous indiquez pour cette recommandation.";
  const recheckSummary = document.querySelector("#mission-recheck-summary");
  recheckSummary.hidden = !recheck;
  recheckSummary.textContent = recheck ? state.missionRecheck.summary : "";
  ui.recommendationSubmit.textContent = state.compareProjects ? "Quel projet avancer ce soir ?" : state.discoveryMode ? "Chercher une cible pour mes horaires"
    : recheck ? "Vérifier les conditions sur ce créneau" : "Préparer ma nuit";
  const availabilityKicker = document.querySelector(".availability-heading .state-kicker");
  if (availabilityKicker) availabilityKicker.textContent = state.guidedInitialConfiguration ? "Configuration initiale · Choix des horaires" : "Préparer une séance";
  const title = document.querySelector("#projects-title");
  const hasSavedProjects = Object.keys(state.configurationDraft.projects || {}).length > 0;
  if (title) title.textContent = configured && hasSavedProjects ? "Mes projets" : "Que souhaitez-vous photographier ?";
  const number = document.querySelector("#projects-step-number");
  if (number) number.hidden = configured;
  const intro = document.querySelector("#projects-intro");
  if (intro) intro.textContent = configured && hasSavedProjects
    ? "Retrouvez votre avancement et préparez une prochaine séance. Vos projets sont conservés d’une nuit à l’autre."
    : "Un projet décrit votre cible, votre filtre et le temps total à accumuler sur une ou plusieurs nuits.";
  const hasProjects = Object.keys(state.configurationDraft.projects || {}).length > 0;
  const creation = document.querySelector("#project-create");
  if (creation) creation.dataset.firstProject = String(!hasProjects);
  const next = document.querySelector("#projects-next");
  if (next) {
    next.hidden = simple && !hasProjects;
    next.textContent = simple ? (configured ? "Préparer une séance" : "Enregistrer et choisir mes horaires") : "Continuer vers la vérification";
  }
  const actions = document.querySelector("#projects-step > .wizard-actions");
  if (actions) actions.dataset.projectsConfigured = String(configured);
  const form = document.querySelector("#availability-form");
  if (form) form.hidden = view === "review";
  const review = document.querySelector("#review-step");
  if (review) {
    if (view === "availability") review.dataset.proOnly = "true";
    else delete review.dataset.proOnly;
  }
  if (typeof renderSearchResume === "function") renderSearchResume();
}

function prepareGuidedProjectCreation() {
  const hasProjects = Object.keys(state.configurationDraft.projects || {}).length > 0;
  const creation = document.querySelector("#project-create");
  if (appliedUiMode === "simple" && !hasProjects && creation) {
    if (!creation.open) return;
    if (!state.projectTemplates) loadProjectTemplates();
    else if (state.projectCreationEquipmentId !== state.configurationDraft.equipment?.preset_id) renderNewProjectIntents();
  }
}

function navigateGuidedProjects() {
  if (guardUnresolvedAcceptance() || state.savingProjectProgress) return;
  if (renderProjects()) setView("projects");
}

function configurationDraftMatchesSaved(configuration = state.configuration) {
  const comparable = draft => ({
    site: draft.site ? {name:draft.site.name, latitude:draft.site.latitude,
      longitude:draft.site.longitude, bortle:draft.site.bortle} : null,
    equipment: draft.equipment, projects: draft.projects,
  });
  return JSON.stringify(comparable(state.configurationDraft))
    === JSON.stringify(comparable(draftFromConfiguration(configuration)));
}

function prepareGuidedSession({saveDraft = false, projectId} = {}) {
  if (guardUnresolvedAcceptance() || state.savingProjectProgress || !confirmDiscardProjectProgress()) return;
  if (projectId !== undefined) {
    // An explicit saved-project choice supersedes any previous alternative search.
    setDiscoveryMode(false);
    state.selectedProjectId = projectId;
  }
  state.missionRecheck = null;
  const unchanged = configurationDraftMatchesSaved();
  if (!unchanged) {
    if (saveDraft) {saveConfiguration(); return;}
    showFormError("Votre configuration contient des modifications. Enregistrez-les avant de préparer une séance.");
    setView("projects");
    return;
  }
  showFormError("");
  const planProjectId = projectId ?? null;
  if (state.savedMissionProjectId && state.savedMissionProjectId !== planProjectId) {
    state.savedMissionProjectId = planProjectId;
    renderSavedMissionChoices();
  }
  setView("availability");
}

// One explicit user confirmation; the existing durable evidence/credit APIs remain authoritative.
const photoAddition = {projectId: null, sessions: [], selected: null, busy: false, generation: 0};
function photoElement(id) { return document.getElementById(`photos-${id}`); }
function photoMessage(message, kind = "") {
  const el = photoElement("status"); el.textContent = message;
  el.classList.toggle("error", kind === "error");
  el.classList.toggle("confirmation-success", kind === "success");
}
function photoSeconds() {
  const saved = usableEvidence(photoAddition.selected);
  if (saved) return Number(saved.usable_integration_duration);
  const frames = Number(photoElement("frames").value), seconds = Number(photoElement("seconds").value);
  const total = frames * seconds;
  return Number.isSafeInteger(frames) && frames > 0 && Number.isFinite(seconds) && seconds >= .000001
    && Number.isFinite(total) && total <= Number.MAX_SAFE_INTEGER ? total : null;
}
function photoSessionChoiceStatus(session) {
  return noRetainedImages(session) ? "Aucune image retenue"
    : session.credit ? `Déjà ajouté : ${usablePoseDuration(session.session_credit_seconds)}`
    : session.execution.status === "completed" ? "Photos à renseigner" : sessionStatus(session.execution.status);
}
function rememberPhotoSession(session) {
  photoAddition.selected = session;
  photoAddition.sessions = photoAddition.sessions.map(item =>
    item.execution.execution_id === session.execution.execution_id ? session : item);
}
function renderPhotoAddition() {
  const session = photoAddition.selected, status = session?.execution.status;
  const saved = usableEvidence(session), duration = photoSeconds();
  // Reconcile the displayed choice with the server-confirmed session, without reopening.
  if (session) {
    const option = Array.from(photoElement("choice").children).find(item => item.value === session.execution.execution_id);
    if (option?.dataset.photoLabel) option.textContent = `${option.dataset.photoLabel} · ${photoSessionChoiceStatus(session)}`;
  }
  const allowed = ["completed", "in_progress"].includes(status) && !session?.credit
    && Number.isFinite(session?.current_acquired_seconds);
  photoElement("inputs").hidden = !allowed || Boolean(saved);
  photoElement("frames").disabled = photoAddition.busy;
  photoElement("seconds").disabled = photoAddition.busy;
  photoElement("choice").disabled = photoAddition.busy;
  photoElement("close").disabled = photoAddition.busy;
  photoElement("submit").disabled = photoAddition.busy || !allowed || duration == null;
  photoElement("submit").hidden = !allowed;
  const before = session?.current_acquired_seconds;
  photoElement("preview").textContent = session?.credit
    ? `Déjà ajouté : ${usablePoseDuration(session.session_credit_seconds)}. Total actuel : ${usablePoseDuration(before)}.`
    : allowed && duration != null
      ? `À ajouter : ${usablePoseDuration(duration)}. Votre total passera de ${usablePoseDuration(before)} à ${usablePoseDuration(before + duration)}${session.target_hours == null ? "" : ` sur ${session.target_hours} h`}.`
      : allowed ? "Indiquez uniquement les nouveaux clichés conservés de cette séance, après le tri."
        : status === "interrupted" ? "Cette séance est interrompue. L’ajout de photos n’est pas disponible pour cet état ; votre avancement reste inchangé."
        : "Choisissez la séance correspondant à vos nouveaux clichés. Aucune séance ne sera créée ici.";
  photoElement("baseline").textContent = allowed && Number(session.historical_baseline_seconds) > 0 && !session.historical_baseline_confirmed
    ? `Votre total de départ de ${usablePoseDuration(session.historical_baseline_seconds)} sera conservé. En confirmant l’ajout, vous confirmez que les nouveaux clichés ne sont pas déjà comptés dans ce total.` : "";
  photoElement("finish").textContent = allowed && status === "in_progress"
    ? "Cette séance est encore ouverte. Le bouton ci-dessous confirme que vos prises de vue sont finies : il terminera cette séance puis ajoutera uniquement la durée des clichés indiqués." : "";
  photoElement("submit").textContent = photoAddition.busy ? "Enregistrement en cours…"
    : `${status === "in_progress" ? "Terminer la séance et ajouter" : "Ajouter"} ${duration == null ? "mes photos conservées" : `${usablePoseDuration(duration)} à mon projet`}`;
}
async function photoRequest(url, options) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await sessionFetch(url, {...options, signal: controller.signal});
    if (!response.ok) throw await sessionHttpError(response);
    return await response.json();
  }
  finally { clearTimeout(timeout); }
}
async function photoRead(url) {
  return photoRequest(url, {cache: "no-store"});
}
function photoSessionUrl(id) { return `/v1/executions/${encodeURIComponent(id)}/session`; }
async function openPhotoAddition(projectId, {executionId = null} = {}) {
  if (photoAddition.busy) return;
  const generation = ++photoAddition.generation;
  photoAddition.projectId = projectId; photoAddition.selected = null; photoAddition.sessions = [];
  photoElement("title").textContent = `Ajouter mes photos conservées · ${readableTargetName(projectId)}`;
  photoElement("choice").replaceChildren();
  photoElement("frames").value = ""; photoElement("seconds").value = "";
  if (!photoElement("dialog").open) photoElement("dialog").showModal();
  photoMessage("Lecture des séances enregistrées…"); renderPhotoAddition();
  try {
    const [sessions, progress] = await Promise.all([photoRead("/v1/execution-sessions"), photoRead(`/v1/projects/${encodeURIComponent(projectId)}/progress`)]);
    if (generation !== photoAddition.generation || !photoElement("dialog").open) return;
    photoAddition.sessions = sessions.filter(item => item.project_id === projectId);
    const placeholder = document.createElement("option"); placeholder.value = "";
    placeholder.textContent = "Choisir la date et le filtre de mes photos"; photoElement("choice").append(placeholder);
    const labels = new Map(photoAddition.sessions.map(item => {
      const zone = missionTimezone(item.mission, item);
      const filter = progress.acquisition_intents?.find(intent => intent.acquisition_intent_id === item.acquisition_intent_id)?.filter_type;
      return [item.execution.execution_id, `${missionDateTimeLabel(item.execution.actual_start || item.chronology_at, zone)} · Filtre ${filter === "Ha" ? "Hα" : filter || "à vérifier"}`];
    }));
    const groups = new Map();
    for (const [id, label] of labels) {
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(id);
    }
    for (const ids of groups.values()) ids.sort();
    for (const item of photoAddition.sessions) {
      const option = document.createElement("option"); option.value = item.execution.execution_id;
      const label = labels.get(item.execution.execution_id), sameTime = groups.get(label);
      const distinction = sameTime.length > 1 ? ` · Séance ${sameTime.indexOf(item.execution.execution_id) + 1} sur ${sameTime.length}` : "";
      option.dataset.photoLabel = `${label}${distinction}`;
      option.textContent = `${option.dataset.photoLabel} · ${photoSessionChoiceStatus(item)}`;
      photoElement("choice").append(option);
    }
    // A known session is an explicit selection from the finished-session panel.
    const explicitSession = executionId && photoAddition.sessions.find(item => item.execution.execution_id === executionId);
    if (explicitSession || photoAddition.sessions.length === 1) {
      photoAddition.selected = explicitSession || photoAddition.sessions[0];
      photoElement("choice").value = photoAddition.selected.execution.execution_id;
    }
    photoMessage(photoAddition.sessions.length ? "" : "Aucune séance enregistrée pour ce projet. Les images acquises avant le suivi restent accessibles dans Modifier mon projet.");
    renderPhotoAddition();
  } catch (_) { photoMessage("Impossible de lire les séances. Fermez puis rouvrez cet écran pour réessayer. Aucune durée ajoutée.", "error"); }
}
async function submitPhotoAddition() {
  if (photoAddition.busy || !photoAddition.selected) return;
  const snapshot = photoAddition.selected, executionId = snapshot.execution.execution_id;
  const seconds = photoSeconds();
  if (seconds == null || !Number.isFinite(snapshot.current_acquired_seconds) || snapshot.credit || !["completed", "in_progress"].includes(snapshot.execution.status)) return;
  photoAddition.busy = true; photoMessage("Enregistrement en cours…"); renderPhotoAddition();
  const key = `astropilot.quickPhotos.${executionId}`;
  try {
    let canonical = await photoRead(photoSessionUrl(executionId));
    const changed = canonical.project_id !== photoAddition.projectId || canonical.acquisition_intent_id !== snapshot.acquisition_intent_id
      || canonical.profile_revision !== snapshot.profile_revision || canonical.execution.status !== snapshot.execution.status
      || JSON.stringify(canonical.evidence) !== JSON.stringify(snapshot.evidence);
    if (changed || canonical.credit) throw new Error("changed");
    const post = async (url, body, headers = {}) => {
      return photoRequest(url, {method: "POST", headers: {"Content-Type": "application/json", ...headers}, body: JSON.stringify(body)});
    };
    if (canonical.execution.status === "in_progress") {
      const end = new Date(), start = new Date(canonical.execution.actual_start);
      if (!Number.isFinite(start.getTime()) || end < start) throw new Error("invalid_start");
      await post("/v1/execution-transitions", {execution_id: executionId, mission_id: canonical.mission_id,
        status: "completed", actual_start: canonical.execution.actual_start, actual_end: end.toISOString(),
        actual_duration: (end - start) / 1000}, await guardianTransitionHeaders(executionId));
      canonical = await photoRead(photoSessionUrl(executionId));
    }
    if (canonical.execution.status !== "completed") throw new Error("not_completed");
    let evidence = usableEvidence(canonical);
    if (!evidence) {
      const pending = JSON.parse(localStorage.getItem(key) || "null");
      const evidenceId = pending?.evidence_id || crypto.randomUUID();
      localStorage.setItem(key, JSON.stringify({evidence_id: evidenceId}));
      await post("/v1/outcome-evidence", {evidence_id: evidenceId, execution_id: executionId,
        category: "acquisition", source: "user", observed_at: new Date().toISOString(), usable_integration_duration: seconds});
      canonical = await photoRead(photoSessionUrl(executionId)); evidence = usableEvidence(canonical);
    }
    if (!evidence || Number(evidence.usable_integration_duration) !== seconds || canonical.credit) throw new Error("changed");
    // Do not acknowledge a changed historical baseline or other credit unseen in the preview.
    if (canonical.profile_revision !== snapshot.profile_revision) throw new Error("changed");
    await post(`/v1/executions/${encodeURIComponent(executionId)}/intent-progress-credit`, {
      expected_revision: canonical.profile_revision, evidence_ids: [evidence.evidence_id],
      confirm_historical_baseline: Number(canonical.historical_baseline_seconds) > 0 && !canonical.historical_baseline_confirmed});
    canonical = await photoRead(photoSessionUrl(executionId));
    if (!canonical.credit) throw new Error("unconfirmed");
    rememberPhotoSession(canonical); localStorage.removeItem(key);
    photoMessage(`Photos ajoutées : ${usablePoseDuration(canonical.session_credit_seconds)}. Total : ${usablePoseDuration(canonical.current_acquired_seconds)}${canonical.remaining_hours == null ? "" : ` ; il reste ${usablePoseDuration(canonical.remaining_hours * 3600)}`}.`, "success");
    renderProjects();
  } catch (_) {
    try {
      const canonical = await photoRead(photoSessionUrl(executionId));
      rememberPhotoSession(canonical);
      if (canonical.credit) {
        localStorage.removeItem(key);
        renderProjects();
      }
      photoMessage(canonical.credit ? "Cet ajout est déjà enregistré. Le total relu ci-dessous est conservé ; aucun second ajout n’est nécessaire."
        : usableEvidence(canonical) ? "La durée est enregistrée mais pas encore ajoutée. Vérifiez le total relu, puis confirmez à nouveau l’ajout."
        : "L’ajout n’est pas confirmé. Vérifiez la séance et les valeurs relues avant de réessayer.", canonical.credit ? "success" : "error");
    } catch (_) {
      photoAddition.selected = null;
      photoMessage("Résultat non confirmé et relecture impossible. Fermez puis rouvrez cet écran avant de réessayer. Ne créez pas une nouvelle séance.", "error");
    }
  } finally {
    photoAddition.busy = false; renderPhotoAddition();
    photoElement("status").scrollIntoView({block: "nearest"});
  }
}

function renderSimpleProjects(entries) {
  const region = document.querySelector("#simple-projects");
  if (!region) return;
  const generation = (state.simpleProjectsGeneration || 0) + 1;
  state.simpleProjectsGeneration = generation;
  state.progressEditorGeneration = (state.progressEditorGeneration || 0) + 1;
  region.replaceChildren();
  region.hidden = !entries.length;
  region.dataset.hasDrafts = String(entries.some(([key]) => !Object.hasOwn(state.configuration?.projects || {}, key)));
  const configuration = state.configuration;
  for (const [key, project] of entries) {
    const card = document.createElement("article");
    card.className = "simple-project-card";
    const heading = document.createElement("h3");
    heading.textContent = readableTargetName(key);
    const status = document.createElement("div");
    const saved = Object.hasOwn(configuration?.projects || {}, key);
    status.textContent = saved ? "Lecture de l’avancement enregistré…" : "Projet ajouté au brouillon ; l’enregistrement reste à confirmer.";
    const controls = document.createElement("div");
    controls.className = "simple-project-actions";
    const prepare = document.createElement("button");
    prepare.type = "button"; prepare.className = "primary-button";
    prepare.textContent = configurationDraftMatchesSaved() ? "Préparer une séance sur ce projet" : "Enregistrer et préparer une séance sur ce projet";
    prepare.disabled = true;
    prepare.addEventListener("click", () => prepareGuidedSession({saveDraft:true, projectId:key}));
    const more = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Images antérieures et détails des séances photo";
    const purpose = document.createElement("p");
    purpose.textContent = "Après chaque séance, vous pouvez ajouter son temps de pose utilisable au projet. NightMerit conserve le total, nuit après nuit, séparément pour chaque filtre. Chaque ajout doit être confirmé par vous.";
    const note = document.createElement("p");
    note.textContent = "Vous avez suivi cette séance dans NightMerit ? Retrouvez-la pour enregistrer le temps de pose des images que vous gardez, sans les pauses ni les images rejetées.";
    const sessions = document.createElement("button");
    sessions.type = "button"; sessions.className = "secondary-button";
    sessions.textContent = "Retrouver les plans de ce projet";
    sessions.disabled = !saved;
    sessions.addEventListener("click", () => openProjectSavedMissions(key));
    const edit = document.createElement("button");
    edit.type = "button"; edit.className = "secondary-button";
    edit.textContent = "Renseigner mon temps de départ"; edit.disabled = !saved;
    edit.addEventListener("click", () => openProjectProgress(key));
    const earlierImages = document.createElement("p");
    earlierImages.textContent = "Vous aviez déjà des images avant ce suivi ? Renseignez leur temps de pose total comme temps de départ, sans inclure les séances déjà ajoutées par NightMerit.";
    more.append(summary, purpose, note, sessions, earlierImages, edit);
    const modify = document.createElement("button");
    modify.type = "button"; modify.className = "secondary-button";
    modify.textContent = "Modifier mon projet"; modify.disabled = !saved;
    modify.addEventListener("click", () => openProjectProgress(key));
    const addPhotos = document.createElement("button");
    addPhotos.type = "button"; addPhotos.className = "secondary-button";
    addPhotos.textContent = "Ajouter mes photos conservées"; addPhotos.disabled = !saved;
    addPhotos.addEventListener("click", () => openPhotoAddition(key));
    controls.append(addPhotos, modify, prepare, projectRemovalButton(key, {saved}));
    card.append(heading, status, controls, more);
    region.append(card);
    if (!saved) continue;
    fetch(`/v1/projects/${encodeURIComponent(key)}/progress`).then(async response => {
      if (!response.ok) throw new Error("progress unavailable");
      const data = await response.json();
      if (state.simpleProjectsGeneration !== generation || state.configuration !== configuration) return;
      status.replaceChildren();
      const targets = data.acquisition_intent_targets || [];
      prepare.disabled = !targets.length;
      const balance = createProjectBalance(data);
      if (balance) status.append(balance);
      else status.textContent = "L’objectif par filtre reste à renseigner. Votre projet historique est conservé.";
    }).catch(() => {
      if (state.simpleProjectsGeneration === generation && state.configuration === configuration) {
        status.textContent = "L’avancement ne peut pas être relu. Vos données sont conservées ; rouvrez Mes projets pour réessayer.";
        prepare.disabled = true;
      }
    });
  }
}

// Read-only view of the server's effective totals, including prior images and
// credited sessions. Missing goals/progress must never become invented zeros.
function createProjectBalance(data) {
  const intents = data.acquisition_intents || [];
  if (!intents.length) return null;
  const section = document.createElement("section");
  section.className = "project-balance";
  const table = document.createElement("table");
  const caption = document.createElement("caption");
  caption.textContent = "Bilan du projet par filtre";
  const head = document.createElement("thead");
  const headings = document.createElement("tr");
  for (const label of ["Filtre", "Objectif", "Acquis", "Reste à faire"]) {
    const cell = document.createElement("th"); cell.scope = "col";
    cell.textContent = label; headings.append(cell);
  }
  head.append(headings);
  const body = document.createElement("tbody");
  const targets = new Map((data.acquisition_intent_targets || []).map(item => [item.acquisition_intent_id, item]));
  const progress = new Map((data.intent_progress_breakdown || []).map(item => [item.acquisition_intent_id, item]));
  const known = value => Number.isFinite(value) && value >= 0;
  const time = seconds => progressDuration(Math.round(seconds));
  let missingProgress = false;
  for (const intent of intents) {
    const id = intent.acquisition_intent_id;
    const target = targets.get(id), acquired = progress.get(id);
    const goalKnown = Number.isFinite(target?.target_hours) && target.target_hours > 0;
    const acquiredKnown = known(acquired?.effective_total_seconds);
    const remainingKnown = goalKnown && acquiredKnown && known(acquired?.remaining_hours);
    missingProgress ||= !acquiredKnown;
    const row = document.createElement("tr"); row.dataset.intentId = id;
    const filter = document.createElement("th"); filter.scope = "row";
    filter.textContent = intent.filter_type === "Ha" ? "Hα" : intent.filter_type || "À confirmer";
    const goal = document.createElement("td"); goal.dataset.balanceField = "goal";
    goal.textContent = goalKnown ? time(target.target_hours * 3600) : "Non défini";
    const total = document.createElement("td"); total.dataset.balanceField = "acquired";
    total.textContent = acquiredKnown ? time(acquired.effective_total_seconds) : "Non renseigné";
    const remaining = document.createElement("td"); remaining.dataset.balanceField = "remaining";
    remaining.textContent = remainingKnown ? time(acquired.remaining_hours * 3600)
      : !goalKnown ? "Objectif à définir" : "À calculer";
    if (remainingKnown && acquired.remaining_hours === 0) {
      const reached = document.createElement("small"); reached.textContent = "Objectif atteint";
      remaining.append(reached);
    }
    row.append(filter, goal, total, remaining); body.append(row);
  }
  table.append(caption, head, body); section.append(table);
  const note = document.createElement("p"); note.className = "field-note";
  note.textContent = "Acquis : temps de pose des images conservées, avec vos images antérieures et les séances déjà ajoutées. Installation et images de calibration exclues.";
  section.append(note);
  if (missingProgress) {
    const unknown = document.createElement("p"); unknown.className = "field-note";
    unknown.textContent = "Non renseigné ne signifie pas zéro. Renseignez votre temps de départ dans « Modifier mon projet » pour calculer le reste à faire.";
    section.append(unknown);
  }
  return section;
}

function addSimpleDurationFields(section, mode, manual, update, locked, advanced = []) {
  const wrapper = document.createElement("details");
  wrapper.dataset.modeDisclosure = "true";
  wrapper.open = typeof appliedUiMode !== "undefined" && appliedUiMode === "pro";
  const summary = document.createElement("summary");
  summary.dataset.simpleText = "J’avais déjà des images avant de commencer ce suivi";
  summary.dataset.proText = "Avancement acquis avant les séances suivies dans NightMerit";
  summary.textContent = summary.dataset[wrapper.open ? "proText" : "simpleText"];
  const heading = document.createElement("p");
  heading.textContent = "Temps de pose utilisable de ces images";
  const info = document.createElement("p");
  const example = document.createElement("p");
  example.textContent = "Exemple : 30 images conservées de 3 minutes = 1 heure et 30 minutes. N’incluez pas les séances déjà ajoutées au projet ni les images rejetées, flats, darks et bias.";
  const fields = document.createElement("div");
  fields.className = "form-grid two-columns";
  const hours = progressInput("Heures ", "", "simple_hours");
  const minutes = progressInput("Minutes ", "", "simple_minutes");
  const h = hours.querySelector("input"), m = minutes.querySelector("input");
  h.step = "1"; m.max = "59.999999999";
  h.disabled = m.disabled = locked;
  fields.append(hours, minutes);
  const enter = document.createElement("button");
  enter.type = "button"; enter.className = "secondary-button";
  enter.textContent = "Renseigner une durée totale connue";
  enter.disabled = locked;
  const precisionNote = document.createElement("p");
  precisionNote.role = "alert"; precisionNote.className = "error";
  precisionNote.textContent = "Ces heures ne permettent pas de conserver exactement les fractions de seconde. La durée enregistrée est conservée. Choisissez d’autres heures ou annulez cette modification.";
  precisionNote.hidden = true;
  let reflectedSeconds = null, reflectedHours = null, reflectedMinutes = null;
  const reflect = () => {
    section.dataset.durationPrecisionLoss = "false"; precisionNote.hidden = true;
    fields.hidden = mode.value !== "manual";
    enter.hidden = mode.value !== "unknown";
    const seconds = Number(manual.querySelector("input").value);
    const known = manual.querySelector("input").value !== "" && Number.isFinite(seconds) && seconds >= 0;
    h.value = known ? Math.floor(seconds / 3600) : "";
    m.value = known ? (seconds % 3600) / 60 : "";
    reflectedSeconds = known ? seconds : null;
    reflectedHours = known ? Number(h.value) : null;
    reflectedMinutes = known ? Number(m.value) : null;
    info.textContent = locked ? "Ce temps est conservé et verrouillé car des séances ont déjà été ajoutées au projet. Pour ajouter une nouvelle séance, retrouvez sa session NightMerit depuis Mes projets."
      : mode.value === "detailed" ? "Ce temps est calculé à partir du nombre de poses conservées et de leur durée."
      : mode.value === "unknown" ? "Ce temps n’est pas encore renseigné. Si vous commencez sans images, cliquez sur « Renseigner une durée totale connue », puis saisissez 0 heure et 0 minute."
      : "Indiquez uniquement le temps de pose des images conservées avant ce suivi. Si vous commencez sans images, laissez 0 heure et 0 minute. Si vous modifiez seulement l’objectif, ne changez pas ces valeurs.";
  };
  const original = manual.querySelector("input");
  const change = () => {
    const wholeHours = Number(h.value), extraMinutes = Number(m.value);
    const valid = h.value !== "" && m.value !== "" && Number.isInteger(wholeHours) && wholeHours >= 0
      && Number.isFinite(extraMinutes) && extraMinutes >= 0 && extraMinutes < 60;
    const next = valid ? reflectedSeconds !== null && extraMinutes === reflectedMinutes
      ? wholeHours === reflectedHours ? reflectedSeconds : durationWithWholeHours(reflectedSeconds, wholeHours)
      : wholeHours * 3600 + extraMinutes * 60 : null;
    const precisionLoss = valid && !Number.isFinite(next);
    section.dataset.durationPrecisionLoss = precisionLoss ? "true" : "false";
    precisionNote.hidden = !precisionLoss;
    original.value = precisionLoss ? reflectedSeconds : next ?? "";
    update();
  };
  h.addEventListener("input", change); m.addEventListener("input", change);
  original.addEventListener("input", reflect); mode.addEventListener("change", reflect);
  enter.addEventListener("click", () => {mode.value = "manual"; update(); reflect();});
  for (const child of [mode, manual]) child.dataset.proOnly = "true";
  for (const child of [heading, info, example, fields, enter]) child.dataset.simpleOnly = "true";
  wrapper.append(summary, heading, info, example, ...advanced, fields, precisionNote, enter);
  section.append(wrapper); reflect();
}

function prefillConfiguration() {
  renderPresetChoices();
  document.querySelector("#equipment-reference-applied").textContent = "";
  for (const card of document.querySelectorAll(".equipment-reference-card")) {
    const check = card.querySelector("input[type=checkbox]");
    if (check) check.checked = false;
    const button = card.querySelector("button");
    if (button) button.disabled = true;
  }
  const site = state.configurationDraft.site || {};
  document.querySelector("#site-name").value = site.name?.trim() ? site.name : "Mon site";
  document.querySelector("#site-latitude").value = site.latitude ?? "";
  document.querySelector("#site-longitude").value = site.longitude ?? "";
  document.querySelector("#site-bortle").value = site.bortle ?? "";

  const custom = state.configurationDraft.equipment?.custom;
  const kind = custom ? "custom" : "preset";
  document.querySelector(`input[name="equipment-kind"][value="${kind}"]`).checked = true;
  const presetId = state.configurationDraft.equipment?.preset_id;
  const preset = [...document.querySelectorAll('input[name="preset-equipment"]')]
    .find((input) => input.value === presetId);
  if (preset) preset.checked = true;
  updateEquipmentSearch();
  for (const [name, selector, type] of customEquipmentFields) {
    const input = document.querySelector(selector);
    if (type === "boolean") input.checked = Boolean(custom?.[name]);
    else input.value = custom?.[name] ?? "";
  }
  toggleEquipmentKind();
  renderProjects();
  renderSiteSummary();
}

function renderSiteSummary() {
  const [site] = readSite();
  text("#site-summary", site ? `${site.name} · Position confirmée · Bortle ${site.bortle}`
    : "Confirmez votre position et la qualité du ciel (Bortle).");
}

function readSite() {
  const latitudeInput = document.querySelector("#site-latitude").value.trim();
  const longitudeInput = document.querySelector("#site-longitude").value.trim();
  const bortleInput = document.querySelector("#site-bortle").value.trim();
  const site = {
    name: document.querySelector("#site-name").value.trim(),
    latitude: Number(latitudeInput),
    longitude: Number(longitudeInput),
    bortle: Number(bortleInput),
  };
  if (!site.name) return [null, "Donnez un nom à votre site."];
  if (!latitudeInput || !longitudeInput) {
    return [null, "Indiquez votre lieu d’observation : utilisez votre position ou saisissez les coordonnées."];
  }
  if (!latitudeInput || !Number.isFinite(site.latitude) || site.latitude < -90 || site.latitude > 90) {
    return [null, "La latitude doit être comprise entre −90 et 90."];
  }
  if (!longitudeInput || !Number.isFinite(site.longitude) || site.longitude < -180 || site.longitude > 180) {
    return [null, "La longitude doit être comprise entre −180 et 180."];
  }
  if (!bortleInput || !Number.isInteger(site.bortle) || site.bortle < 1 || site.bortle > 9) {
    return [null, "La valeur Bortle doit être un entier de 1 à 9."];
  }
  return [site, null];
}

function readCustomEquipment() {
  const custom = {};
  for (const [name, selector, type] of customEquipmentFields) {
    const input = document.querySelector(selector);
    if (type === "boolean") {
      custom[name] = input.checked;
    } else if (type === "number") {
      custom[name] = Number(input.value);
      if (!Number.isFinite(custom[name]) || custom[name] <= 0) {
        return [null, "Toutes les mesures du matériel doivent être positives."];
      }
    } else {
      custom[name] = input.value.trim();
      if (!custom[name]) {
        return [null, "Renseignez le fabricant et le modèle de l’optique et de la caméra."];
      }
    }
  }
  return [custom, null];
}

function readEquipment() {
  const kind = document.querySelector('input[name="equipment-kind"]:checked')?.value;
  if (kind === "custom") {
    const [custom, error] = readCustomEquipment();
    return [custom ? { custom } : null, error];
  }
  const selected = document.querySelector('input[name="preset-equipment"]:checked');
  if (!selected) return [null, "Choisissez une configuration matérielle."];
  if (selected.closest(".equipment-choice").hidden) {
    return [null, "Votre configuration sélectionnée est masquée par la recherche. Cliquez sur « Revoir toute la liste » ou choisissez un autre matériel."];
  }
  return [{ preset_id: selected.value }, null];
}

function selectedEquipmentName() {
  const equipment = state.configurationDraft.equipment;
  if (equipment?.custom) {
    const custom = equipment.custom;
    return `${custom.optics_manufacturer} ${custom.optics_model} + ${custom.camera_manufacturer} ${custom.camera_model}`;
  }
  const choice = (state.configuration?.preset_equipment || []).find(
    (preset) => preset.id === equipment?.preset_id,
  );
  return choice?.name || "Matériel à confirmer";
}

function renderReview() {
  const site = state.configurationDraft.site;
  text("#review-site", site.name);
  text("#review-coordinates", `${site.latitude}, ${site.longitude}`);
  text("#review-bortle", `Bortle ${site.bortle}`);
  text("#review-equipment", selectedEquipmentName());
  const count = Object.keys(state.configurationDraft.projects || {}).length;
  text("#review-projects", count ? `${count} projet${count > 1 ? "s" : ""} conservé${count > 1 ? "s" : ""}` : "Aucun projet pour l’instant");
}

function configurationPayload() {
  const site = state.configurationDraft.site;
  const payload = {
    site: {
      name: site.name,
      latitude: site.latitude,
      longitude: site.longitude,
      bortle: site.bortle,
    },
    equipment: state.configurationDraft.equipment,
    projects: copyProjects(state.configurationDraft.projects),
  };
  if (state.configuration?.configured) {
    payload.expected_revision = state.configuration.profile_revision;
  }
  return payload;
}

function hideRecoveryConfirmation() {
  ui.configurationRecoveryConfirmation.hidden = true;
}

function showRecoveryConfirmation() {
  if (state.configurationErrorCode !== "configuration_corrupt") return;
  ui.configurationRecoveryConfirmation.hidden = false;
  ui.configurationRecoveryConfirm.focus();
}

function showConfigurationError(message, { code = null } = {}) {
  state.configurationErrorCode = code;
  ui.configurationErrorMessage.textContent = message;
  hideRecoveryConfirmation();
  ui.configurationRecover.hidden = code !== "configuration_corrupt";
  setView("configuration_error");
}

function initializeConfiguration(payload) {
  if (!state.configuration && !payload.configured) state.guidedInitialConfiguration = true;
  if (state.configuration && decisionSiteFingerprint() !== decisionSiteFingerprint(payload.site)) {
    invalidateCurrentDecisionForSiteChange();
  }
  if (state.configuration && (
    state.configuration.profile_revision !== payload.profile_revision
    || JSON.stringify(state.configuration.site) !== JSON.stringify(payload.site)
    || JSON.stringify(state.configuration.equipment) !== JSON.stringify(payload.equipment)
  )) clearAcceptedMission();
  invalidateAvailabilityForSiteChange(state.configuration?.site, payload.site);
  state.configuration = payload;
  state.savedMissionProjectId = null;
  state.savedMissionLoading = false;
  state.savedMissionHistoryUnavailable = false;
  const projectFeedback = document.querySelector("#project-create-feedback");
  if (projectFeedback) projectFeedback.textContent = "";
  try { localStorage.setItem(DECISION_SITE_STORAGE_KEY, decisionSiteFingerprint()); } catch (_) {}
  syncFieldObservationContext();
  setConfigurationDraft(draftFromConfiguration(payload));
  document.querySelector("#legacy-bortle-note").hidden = !payload.needs_configuration_confirmation;
  text("#onboarding-title", payload.needs_configuration_confirmation
    ? "Confirmez votre profil NightMerit."
    : "Préparons NightMerit.");
  ui.onboarding.querySelector(".wizard-heading .state-kicker").textContent =
    payload.needs_configuration_confirmation ? "Profil historique"
      : payload.configured ? "Modifier la configuration" : "Première configuration";
  state.configurationErrorCode = null;
  hideRecoveryConfirmation();
  ui.configurationRecover.hidden = true;
  prefillConfiguration();
  renderAvailabilityTimezone();
  restorePendingFieldObservationInventory();
}

async function restoreSavedMission({preserveActiveMission = false} = {}) {
  const configuration = state.configuration;
  const generation = state.configurationGeneration;
  const readGeneration = (state.savedMissionReadGeneration || 0) + 1;
  state.savedMissionReadGeneration = readGeneration;
  const isCurrent = () => configurationOperationIsCurrent(generation)
    && state.savedMissionReadGeneration === readGeneration
    && state.configuration === configuration && !state.decisionSiteReloadRequired;
  const knownMissions = [state.acceptedMission, ...(state.savedMissions || [])].filter(Boolean);
  const savedMissions = [];
  if (!preserveActiveMission) state.acceptedMission = null;
  const activeMissionAtRead = state.acceptedMission;
  state.savedMissions = [];
  state.savedMissionLoading = true;
  ui.savedMissionEntry.hidden = true;
  if (ui.openSavedMission) ui.openSavedMission.disabled = true;
  if (state.savedMissionProjectId) renderSavedMissionChoices();
  let current = null;
  try {
    const response = await fetch("/v1/accepted-mission/current");
    if (!response.ok) throw new Error("mission_read_unavailable");
    const payload = await response.json();
    const mission = payload?.mission;
    if (isCurrent() && payload?.status === "accepted" && mission
        && payload.mission_id === mission.mission_id
        && payload.selection_id === mission.selection_id
        && payload.decision_id === mission.decision_id) {
      current = {
        decision_id: payload.decision_id,
        selection_id: payload.selection_id,
        mission_id: payload.mission_id,
        selectedCatalogKey: payload.catalog_key,
        acquisitionIntentId: payload.selected_acquisition_intent_id,
        source: "persisted",
        mission,
      };
    }
  } catch (_error) {
    // Availability remains usable if the persisted lineage is unavailable.
  }
  let historyUnavailable = false;
  try {
    const response = await fetch("/v1/accepted-missions", {cache: "no-store"});
    if (!response.ok) throw new Error("saved_mission_history_unavailable");
    const history = await response.json();
    if (!Array.isArray(history)) throw new Error("invalid_saved_mission_history");
    if (!isCurrent()) return;
    for (const payload of history) {
      const mission = payload?.mission;
      if (payload?.status !== "accepted" || !mission || payload.mission_id !== mission.mission_id
          || payload.selection_id !== mission.selection_id || payload.decision_id !== mission.decision_id) {
        throw new Error("invalid_saved_mission_history");
      }
      savedMissions.push({decision_id:payload.decision_id, selection_id:payload.selection_id,
        mission_id:payload.mission_id, selectedCatalogKey:payload.catalog_key,
        acquisitionIntentId:payload.selected_acquisition_intent_id, savedAt:payload.selected_at, source:"persisted", mission});
    }
  } catch (_) {
    historyUnavailable = true;
  }
  try {
    const response = await fetch("/v1/execution-sessions");
    if (!response.ok) throw new Error("saved_session_history_unavailable");
    if (isCurrent()) {
      const sessions = await response.json();
      if (!isCurrent()) return;
      if (!Array.isArray(sessions)) throw new Error("invalid_saved_session_history");
      const seen = new Set(savedMissions.map(item => item.mission_id));
      for (const item of sessions) {
        if (seen.has(item.mission_id)) continue;
        seen.add(item.mission_id);
        savedMissions.push({
          decision_id: item.mission.decision_id, selection_id: item.mission.selection_id,
          mission_id: item.mission_id, selectedCatalogKey: item.project_id,
          acquisitionIntentId: item.acquisition_intent_id, source: "persisted",
          mission: item.mission,
        });
      }
    }
  } catch (_error) {
    // Available plans remain usable, but absence cannot be claimed from a partial read.
    historyUnavailable = true;
  }
  if (!isCurrent()) return;
  // A catalogue retry must not replace a chosen or newly confirmed mission.
  const activeMission = state.acceptedMission;
  const locallyConfirmedMissions = state.savedMissions || [];
  const latestKnownMissions = [...locallyConfirmedMissions, ...knownMissions];
  const cachedPlans = preserveActiveMission && historyUnavailable
    ? knownMissions.filter(item => item.source === "persisted") : [];
  for (const item of [...savedMissions, ...(current ? [current] : [])]) {
    const known = latestKnownMissions.find(previous => previous.mission_id === item.mission_id);
    item.windowTimezone = missionTimezone(item.mission, known || item);
  }
  state.savedMissions = [...new Map([...cachedPlans, ...savedMissions, ...locallyConfirmedMissions]
    .map(item => [item.mission_id, item])).values()];
  if (current && !state.savedMissions.some((item) => item.mission_id === current.mission_id)) {
    state.savedMissions.unshift(current);
  }
  state.acceptedMission = preserveActiveMission || activeMission !== activeMissionAtRead
    ? activeMission : current || state.savedMissions[0] || null;
  state.savedMissionLoading = false;
  state.savedMissionHistoryUnavailable = historyUnavailable;
  renderSavedMissionChoices();
}

function savedMissionsForProject() {
  return (state.savedMissions || []).filter(item => item?.mission && item.source === "persisted"
    && (!state.savedMissionProjectId || item.selectedCatalogKey === state.savedMissionProjectId));
}

function renderSavedMissionChoices() {
  const previous = ui.savedMissionChoice.value;
  const plans = savedMissionsForProject();
  ui.savedMissionChoice.replaceChildren();
  for (const item of plans) {
    const option = document.createElement("option");
    option.value = item.mission_id;
    option.textContent = savedMissionLabel(item);
    ui.savedMissionChoice.append(option);
  }
  const preferred = [previous, state.acceptedMission?.mission_id].find(id => plans.some(item => item.mission_id === id));
  ui.savedMissionChoice.value = preferred || plans[0]?.mission_id || "";
  ui.savedMissionChoice.disabled = !plans.length;
  ui.savedMissionEntry.hidden = !state.savedMissionProjectId && !plans.length
    && !state.savedMissionLoading && !state.savedMissionHistoryUnavailable;
  const heading = document.getElementById("saved-mission-heading");
  if (heading) heading.textContent = state.savedMissionProjectId
    ? `Plans de ${readableTargetName(state.savedMissionProjectId)}` : "Plans de séance enregistrés";
  const status = document.querySelector("#saved-mission-history-status");
  status.hidden = !state.savedMissionLoading && !state.savedMissionHistoryUnavailable && Boolean(plans.length);
  status.textContent = state.savedMissionLoading ? "Lecture des plans enregistrés…"
    : state.savedMissionHistoryUnavailable
      ? "Certains plans n’ont pas pu être chargés. La liste peut être incomplète. Réessayez la lecture."
      : state.savedMissionProjectId ? "Aucun plan enregistré pour ce projet." : "Aucun plan enregistré.";
  for (const [id, hidden] of [
    ["saved-mission-all", !state.savedMissionProjectId],
    ["saved-mission-prepare", !state.savedMissionProjectId || plans.length > 0 || state.savedMissionLoading || state.savedMissionHistoryUnavailable],
    ["saved-mission-retry", !state.savedMissionHistoryUnavailable || state.savedMissionLoading],
  ]) {
    const button = document.getElementById(id);
    if (button) button.hidden = hidden;
  }
  renderSavedMissionAvailability();
}

function renderSavedMissionAvailability() {
  if (!ui.openSavedMission) return;
  const selected = savedMissionsForProject().find(item => item.mission_id === ui.savedMissionChoice.value);
  ui.openSavedMission.disabled = !selected;
  if (ui.savedMissionTarget) ui.savedMissionTarget.textContent = selected ? savedMissionLabel(selected) : "";
}

function openProjectSavedMissions(projectId) {
  if (!Object.hasOwn(state.configuration?.projects || {}, projectId)
      || state.requestingRecommendation || state.savingConfiguration) return;
  const previousViewRevision = state.viewRevision;
  prepareGuidedSession({projectId});
  // A draft or uncertain write may have prevented navigation, even from availability.
  if (state.view !== "availability" || state.viewRevision === previousViewRevision) return;
  state.savedMissionProjectId = projectId;
  renderSavedMissionChoices();
  const details = document.getElementById("beginner-saved-missions");
  if (details) { details.hidden = false; details.open = true; }
  const revision = state.viewRevision;
  requestAnimationFrame(() => {
    if (state.view !== "availability" || state.viewRevision !== revision || state.savedMissionProjectId !== projectId) return;
    const focus = ui.savedMissionChoice.disabled
      ? document.querySelector("#saved-mission-history-status") : ui.savedMissionChoice;
    focus.focus();
    ui.savedMissionEntry.scrollIntoView({block: "center"});
  });
}

function invalidateAvailabilityForSiteChange(previousSite, nextSite) {
  if (!previousSite || !nextSite) return;
  const sameSite = previousSite.latitude === nextSite.latitude
    && previousSite.longitude === nextSite.longitude
    && previousSite.timezone === nextSite.timezone;
  if (sameSite) return;
  document.querySelector("#availability-start").value = "";
  document.querySelector("#availability-end").value = "";
  state.availability = null;
}

async function loadConfiguration({ afterConflict = false } = {}) {
  if (guardUnresolvedAcceptance()) return;
  setView("loading_configuration");
  const generation = beginConfigurationOperation();
  try {
    const response = await fetch("/v1/configuration");
    const payload = await response.json().catch(() => ({}));
    if (!configurationOperationIsCurrent(generation)) return;
    if (!response.ok) {
      if (!configurationOwnsNavigation(generation)) return;
      const code = payload?.detail?.code;
      const message = code === "configuration_corrupt"
        ? "La configuration enregistrée ne peut pas être relue. Réessayez dans un instant."
        : "La configuration est temporairement inaccessible. Réessayez dans un instant.";
      showConfigurationError(message, { code });
      return;
    }
    const ownsNavigation = configurationOwnsNavigation(generation);
    installCurrentConfiguration(payload, generation);
    if (!ownsNavigation) return;
    if (afterConflict) {
      showFormError("La configuration a changé. Vérifiez les dernières valeurs avant de l’enregistrer à nouveau.");
      renderReview();
      setView("review");
    } else if (payload.needs_configuration_confirmation) {
      showFormError("Votre profil historique est conservé. Confirmez la qualité du ciel (Bortle) pour activer les recommandations ; aucune réinitialisation n’est nécessaire.");
      setView("site");
    } else if (payload.configured) {
      showFormError("");
      setView("availability");
      await restoreSavedMission();
    } else {
      showFormError("");
      setView("site");
    }
  } catch (_error) {
    if (!configurationOperationIsCurrent(generation)) return;
    if (!configurationOwnsNavigation(generation)) return;
    showConfigurationError("NightMerit ne parvient pas à charger la configuration. La saisie pourra reprendre après reconnexion.");
  } finally {
    finishConfigurationOperation(generation);
  }
}

async function recoverConfiguration() {
  if (state.configurationErrorCode !== "configuration_corrupt") return;
  if (state.recoveringConfiguration) return;
  state.recoveringConfiguration = true;
  ui.configurationRecoveryConfirm.disabled = true;
  const generation = beginConfigurationOperation();
  try {
    const response = await fetch("/v1/configuration/recover", {
      method: "POST",
    });
    const payload = await response.json().catch(() => ({}));
    if (!configurationOperationIsCurrent(generation)) return;
    if (response.ok && payload.configured === false) {
      const ownsNavigation = configurationOwnsNavigation(generation);
      installCurrentConfiguration(payload, generation);
      if (!ownsNavigation) return;
      showFormError("");
      setView("site");
      return;
    }
    if (!configurationOwnsNavigation(generation)) return;
    const detail = payload?.detail;
    if (detail?.code === "configuration_recovery_conflict") {
      hideRecoveryConfirmation();
      await loadConfiguration();
      return;
    }
    const message = detail?.code === "configuration_recovery_unavailable"
      ? "La réinitialisation est temporairement indisponible. Vous pourrez réessayer plus tard."
      : "La réinitialisation n’a pas pu être confirmée. Vous pouvez réessayer.";
    showConfigurationError(message, { code: "configuration_corrupt" });
  } catch (_error) {
    if (!configurationOperationIsCurrent(generation)) return;
    if (!configurationOwnsNavigation(generation)) return;
    showConfigurationError(
      "Le résultat de la réinitialisation n’a pas pu être confirmé. Vérifiez votre connexion puis réessayez.",
      { code: "configuration_corrupt" },
    );
  } finally {
    finishConfigurationOperation(generation);
    state.recoveringConfiguration = false;
    ui.configurationRecoveryConfirm.disabled = false;
  }
}

async function saveConfiguration({ afterSave = null } = {}) {
  if (state.savingConfiguration) return;
  state.savingConfiguration = true;
  const button = document.querySelector("#save-configuration");
  button.disabled = true;
  showFormError("");
  const generation = beginConfigurationOperation();
  const creatingBeforeFilters = Boolean(afterSave && !state.configuration?.configured);
  try {
    let response = await fetch("/v1/configuration", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(configurationPayload()),
    });
    let payload = response.ok ? await response.json() : await response.json().catch(() => ({}));
    if (!configurationOperationIsCurrent(generation)) return;
    // A first save can reach disk before its reply is lost. Resume only an identical saved draft.
    if (creatingBeforeFilters && response.status === 409 && payload?.detail?.code === "configuration_revision_conflict"
        && configurationOwnsNavigation(generation)) {
      const read = await fetch("/v1/configuration", { cache: "no-store" });
      const saved = read.ok ? await read.json() : null;
      if (!configurationOperationIsCurrent(generation) || !configurationOwnsNavigation(generation)) return;
      if (saved?.configured && configurationDraftMatchesSaved(saved)) {
        response = read;
        payload = saved;
      }
    }
    const detail = payload?.detail;
    if (!response.ok) {
      if (!configurationOwnsNavigation(generation)) return;
      if (response.status === 409 && detail?.code === "configuration_revision_conflict") {
        await loadConfiguration({ afterConflict: true });
        return;
      }
      if (detail?.code === "project_archived_restore_required") {
        projectRemovalNotice("Ce projet est conservé dans l’historique. Utilisez « Remettre dans mes projets » pour retrouver son avancement.");
        setView("projects"); return;
      }
      const target = configurationErrorSteps[detail?.code];
      if (target) {
        showFormError(
          detail?.code === "location_timezone_unresolved"
            ? "Le fuseau horaire du site ne peut pas être déterminé. Vérifiez les coordonnées du site."
            : "Certaines informations doivent être corrigées avant l’enregistrement.",
        );
        setView(target);
        return;
      }
      if (["configuration_corrupt", "configuration_persistence_error"].includes(detail?.code)) {
        showConfigurationError("La configuration ne peut pas être enregistrée pour le moment. Réessayez dans un instant.");
        return;
      }
      showFormError("La configuration n’a pas pu être validée.");
      setView("review");
      return;
    }
    const ownsNavigation = configurationOwnsNavigation(generation);
    installCurrentConfiguration(payload, generation);
    if (!ownsNavigation) return;
    if (afterSave) { await afterSave(); return; }
    setView("availability");
    const savedNotice = document.querySelector("#availability-save-confirmation");
    if (savedNotice) {
      savedNotice.textContent = Object.keys(state.configuration?.projects || {}).length
        ? "Votre projet et votre configuration sont enregistrés. Choisissez maintenant votre disponibilité."
        : "Votre site et votre matériel sont enregistrés. Choisissez vos horaires pour rechercher une cible.";
      savedNotice.hidden = false;
    }
  } catch (_error) {
    if (!configurationOperationIsCurrent(generation)) return;
    if (!configurationOwnsNavigation(generation)) return;
    if (afterSave && state.view === "equipment") {
      showFormError("Connexion interrompue. Votre saisie est conservée. Réessayez avec « Continuer vers les filtres ».");
      return;
    }
    showFormError("Connexion impossible pendant l’enregistrement. Vérifiez vos informations puis réessayez.");
    setView("review");
  } finally {
    finishConfigurationOperation(generation);
    state.savingConfiguration = false;
    button.disabled = false;
  }
}

const availabilityFieldsByMode = Object.freeze({
  all_night: [],
  duration: ["duration"],
  start_and_duration: ["start", "duration"],
  until: ["end"],
  fixed_window: ["start", "end"],
});

const availabilityValidationMessages = Object.freeze({
  operational_durations_invalid: "Indiquez des durées entières entre 0 et 240 minutes pour la préparation et les flats.",
  availability_mode_required: "Choisissez votre disponibilité pour cette nuit.",
  availability_duration_required: "Indiquez une durée positive en heures.",
  availability_start_required: "Indiquez une heure de début valide.",
  availability_end_required: "Indiquez une heure de fin valide.",
  availability_end_must_follow_start: "L’heure de fin doit être postérieure à l’heure de début.",
  availability_timezone_unresolved: "Le fuseau horaire du site ne peut pas être déterminé. Vérifiez les coordonnées du site.",
});

function showAvailabilityError(message) {
  ui.availabilityError.textContent = message || "";
  ui.availabilityError.hidden = !message;
}

const wallClockAvailabilityModes = Object.freeze([
  "start_and_duration",
  "until",
  "fixed_window",
]);

function currentSiteTimezone() {
  const timezone = state.configuration?.site?.timezone;
  return typeof timezone === "string" && timezone.trim() ? timezone.trim() : null;
}

function renderAvailabilityTimezone() {
  const timezone = currentSiteTimezone();
  ui.availabilitySiteTimezone.hidden = !timezone;
  ui.availabilitySiteTimezone.textContent = timezone ? `Fuseau du site : ${timezone}` : "";
  ui.availabilityTimezoneWarning.hidden = Boolean(timezone);
  for (const mode of wallClockAvailabilityModes) {
    const input = document.querySelector(`input[name="availability-mode"][value="${mode}"]`);
    input.disabled = !timezone;
    if (!timezone && input.checked) input.checked = false;
  }
  updateAvailabilityFields();
}

function hoursToIsoDuration(rawValue) {
  if (String(rawValue).trim() === "") return null;
  const hours = Number(rawValue);
  if (!Number.isFinite(hours) || hours <= 0) return null;
  const totalMinutes = Math.round(hours * 60);
  if (totalMinutes <= 0 || Math.abs(totalMinutes / 60 - hours) > 1e-9) return null;
  const wholeHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `PT${wholeHours ? `${wholeHours}H` : ""}${minutes ? `${minutes}M` : ""}`;
}

function normalizeLocalDateTime(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, , month, day, hour, minute] = match.map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  return value;
}

function nextCivilDate(dateValue) {
  const [yearValue, monthValue, dayValue] = dateValue.split("-").map(Number);
  const leapYear = yearValue % 4 === 0 && (yearValue % 100 !== 0 || yearValue % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let year = yearValue;
  let month = monthValue;
  let day = dayValue + 1;
  if (day > daysInMonth[month - 1]) {
    day = 1;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function fixedWindowRolloverDate(start, end) {
  if (!start || !end) return null;
  const startDate = start.slice(0, 10);
  const endDate = end.slice(0, 10);
  if (startDate !== endDate || end.slice(11) >= start.slice(11)) return null;
  return nextCivilDate(endDate);
}

function updateAvailabilityOvernightHint() {
  const mode = document.querySelector('input[name="availability-mode"]:checked')?.value;
  const start = normalizeLocalDateTime(document.querySelector("#availability-start").value);
  const end = normalizeLocalDateTime(document.querySelector("#availability-end").value);
  const rolloverDate = mode === "fixed_window" ? fixedWindowRolloverDate(start, end) : null;
  ui.availabilityOvernightHint.hidden = !rolloverDate;
  ui.availabilityOvernightHint.textContent = rolloverDate
    ? `Fin interprétée le lendemain (${rolloverDate.slice(8, 10)}/${rolloverDate.slice(5, 7)})`
    : "";
}

function availabilityInputError(code) {
  const error = new Error(code);
  error.availabilityCode = code;
  return error;
}

function collectAvailabilityPayload() {
  const mode = document.querySelector('input[name="availability-mode"]:checked')?.value;
  if (!mode) throw availabilityInputError("availability_mode_required");

  const extra = {};
  const preparation = document.querySelector("#availability-preparation-minutes");
  const flats = document.querySelector("#availability-flats-minutes");
  if (preparation?.type === "number" && flats?.type === "number") {
    const prep = Number(preparation.value), calibration = Number(flats.value);
    if (preparation.value === "" || flats.value === "" || !Number.isInteger(prep) || !Number.isInteger(calibration)
        || prep < 0 || prep > 240 || calibration < 0 || calibration > 240) throw availabilityInputError("operational_durations_invalid");
    if (prep !== 30 || calibration !== 10) Object.assign(extra, {preparation_minutes: prep, flats_minutes: calibration});
  }
  if (mode === "all_night") return { mode: "all_night", ...extra };
  if (wallClockAvailabilityModes.includes(mode) && !currentSiteTimezone()) {
    throw availabilityInputError("availability_timezone_unresolved");
  }

  const duration = hoursToIsoDuration(
    document.querySelector("#availability-duration").value,
  );
  const startValue = document.querySelector("#availability-start").value;
  const endValue = document.querySelector("#availability-end").value;
  const start = normalizeLocalDateTime(startValue);
  const end = normalizeLocalDateTime(endValue);

  if (mode === "duration") {
    if (!duration) throw availabilityInputError("availability_duration_required");
    const availability = { mode: "duration" };
    availability.duration = duration;
    return {...availability, ...extra};
  }
  if (mode === "start_and_duration") {
    if (!start) throw availabilityInputError("availability_start_required");
    if (!duration) throw availabilityInputError("availability_duration_required");
    const availability = { mode: "start_and_duration" };
    availability.start_local = start;
    availability.duration = duration;
    return {...availability, ...extra};
  }
  if (mode === "until") {
    if (!end) throw availabilityInputError("availability_end_required");
    const availability = { mode: "until" };
    availability.end_local = end;
    return {...availability, ...extra};
  }
  if (mode === "fixed_window") {
    const recheck = state.missionRecheck;
    if (recheck && !state.discoveryMode && recheck.projectId === state.selectedProjectId
        && recheck.siteFingerprint === decisionSiteFingerprint()
        && startValue === recheck.startLocal && endValue === recheck.endLocal) {
      return {mode: "fixed_window", start: recheck.start, end: recheck.end, ...extra};
    }
    if (!start) throw availabilityInputError("availability_start_required");
    if (!end) throw availabilityInputError("availability_end_required");
    const sameDate = start.slice(0, 10) === end.slice(0, 10);
    if (end === start || (!sameDate && end < start)) {
      throw availabilityInputError("availability_end_must_follow_start");
    }
    const availability = { mode: "fixed_window" };
    availability.start_local = start;
    availability.end_local = end;
    return {...availability, ...extra};
  }
  throw availabilityInputError("availability_mode_required");
}

function updateAvailabilityFields() {
  const mode = document.querySelector('input[name="availability-mode"]:checked')?.value;
  const required = availabilityFieldsByMode[mode] || [];
  for (const field of document.querySelectorAll("[data-availability-field]")) {
    const visible = required.includes(field.dataset.availabilityField);
    field.hidden = !visible;
    field.querySelector("input").disabled = !visible;
  }
  updateAvailabilityOvernightHint();
  showAvailabilityError("");
}

function backendAvailabilityMessage(detail) {
  const code = Array.isArray(detail) ? null : detail?.code;
  if (code === "session_availability_local_datetime_invalid") {
    return "Vérifiez la date et l’heure saisies.";
  }
  if (code === "session_availability_local_time_nonexistent") {
    return "Cette heure locale n’existe pas à cause du changement d’heure. Choisissez une autre heure.";
  }
  if (code === "session_availability_local_time_ambiguous") {
    return "Cette heure locale est ambiguë à cause du changement d’heure. Choisissez une autre heure.";
  }
  if (code === "session_availability_mixed_time_contract") {
    return "Vérifiez votre disponibilité avant de réessayer.";
  }
  if (code === "session_availability_end_must_follow_start") {
    return "L’heure de fin doit être postérieure à l’heure de début.";
  }
  if (code === "session_availability_equal_times_ambiguous") {
    return "Des heures de début et de fin identiques sont ambiguës. Indiquez explicitement le lendemain pour une plage de 24 h.";
  }
  if (code === "session_availability_fixed_window_too_long") {
    return "La plage de disponibilité ne peut pas dépasser 24 heures.";
  }
  const descriptions = Array.isArray(detail)
    ? detail.map((item) => `${item?.msg || ""} ${item?.ctx?.error || ""}`).join(" ")
    : `${detail?.message || ""}`;
  if (descriptions.includes("session_availability_timezone_required")) {
    return "L’heure saisie doit inclure un fuseau horaire valide.";
  }
  if (descriptions.includes("session_availability_duration_must_be_positive")) {
    return "La durée doit être supérieure à zéro.";
  }
  if (descriptions.includes("session_availability_end_must_follow_start")) {
    return "L’heure de fin doit être postérieure à l’heure de début.";
  }
  if (descriptions.includes("invalid_session_availability_fields") || descriptions.includes("Field required")) {
    return "Complétez uniquement les horaires requis pour le mode choisi.";
  }
  return "Vérifiez les informations de disponibilité avant de réessayer.";
}

const partialMessages = Object.freeze({
  no_night: ["Aucune nuit exploitable", "Les prévisions ne montrent pas encore de fenêtre adaptée. Revenez lorsque les conditions évoluent."],
  no_candidate: ["Aucune cible adaptée", "NightMerit n’a trouvé aucune cible compatible avec cette nuit et votre configuration."],
  no_recommendation: ["Décision encore incertaine", "Les données disponibles ne permettent pas d’établir une recommandation suffisamment fiable."],
  no_mission: ["Mission incomplète", "Une cible a été identifiée, mais la mission opérationnelle n’a pas pu être assemblée."],
  no_productive_window: ["Aucun créneau suffisamment productif", "Une nuit astronomique existe, mais aucune fenêtre n’atteint le seuil opérationnel requis par NightMerit."],
});

const creationRefusalMessages = Object.freeze({
  modern_mission_input_required: ["Données de mission manquantes", "Les données nécessaires à la création de la mission sont absentes."],
  preselection_evidence_cannot_authorize_mission: ["Acquisition à sélectionner", "L’évaluation préliminaire ne suffit pas à créer une mission. Sélectionnez une acquisition dans le projet."],
  modern_mission_authorization_required: ["Projet d’acquisition à configurer", "Le projet ne fournit pas les informations nécessaires pour autoriser une mission : acquisition sélectionnée, temps restant et filtre compatible."],
  modern_mission_authorization_mismatch: ["Données d’acquisition incohérentes", "Le champ, l’acquisition ou le temps restant ne correspondent pas aux données autorisées du projet."],
  modern_mission_capacity_insufficient: ["Temps d’acquisition restant insuffisant", "L’acquisition est terminée ou son temps restant n’atteint pas le minimum requis d’une heure."],
  user_availability_required: ["Disponibilité à préciser", "Précisez votre disponibilité pour créer une mission."],
  legacy_filter_cannot_authorize_modern_mission: ["Filtre compatible à configurer", "Le filtre historique ne fournit pas le profil optique précis requis pour cette acquisition."],
});

function targetedIntentAssessments(payload) {
  return (payload.acquisition_intent_assessments || []).filter(item =>
    !(item.reason_codes || []).includes("intent_not_targeted_by_project"));
}

function intentsRefusedForProductiveWindow(payload) {
  const assessments = targetedIntentAssessments(payload);
  return payload.creation_refusal === "no_eligible_acquisition_intent"
    && assessments.length > 0 && assessments.every(item =>
      item.status === "not_eligible" && item.reason_codes?.length === 1
      && item.reason_codes[0] === "insufficient_actionable_productive_window");
}

// Read a historical zone only from the archived response/request, never today's site.
function refusalSiteTimezone(payload, {archived = false, request = null} = {}) {
  const candidate = payload?.weather_trust?.timezone || payload?.weather_context?.timezone || request?.location?.timezone
    || (!archived && typeof currentSiteTimezone === "function" ? currentSiteTimezone() : null);
  if (candidate) {
    try { return new NightMeritTime.DateTimeFormat("fr-CH", {timeZone: candidate}).resolvedOptions().timeZone; }
    catch (_) { /* Unknown zones retain an explicit UTC fallback. */ }
  }
  return "UTC";
}

function refusalTimeLabel(value, timeZone) {
  if (!value || !Number.isFinite(Date.parse(value))) return "non précisé";
  if (!timeZone) return analysisTimeLabel(value);
  return new NightMeritTime.DateTimeFormat("fr-CH", {timeZone, year:"numeric", month:"2-digit",
    day:"2-digit", hour:"2-digit", minute:"2-digit", hour12:false,
    timeZoneName:"shortOffset"}).format(new Date(value));
}

function refusalRangeLabel(start, end, timeZone) {
  if (![start, end].every(value => value && Number.isFinite(Date.parse(value)))) return "";
  const day = new NightMeritTime.DateTimeFormat("fr-CH", {timeZone, year:"numeric", month:"2-digit", day:"2-digit"});
  const hour = new NightMeritTime.DateTimeFormat("fr-CH", {timeZone, hour:"2-digit", minute:"2-digit", hour12:false});
  const a = new Date(start), b = new Date(end);
  const from = `${day.format(a)}, ${hour.format(a)}`;
  const until = day.format(a) === day.format(b) ? hour.format(b) : `${day.format(b)}, ${hour.format(b)}`;
  return `${from} → ${until} · ${timeZone}`;
}

function refusalEvaluatedRange(payload, timeZone) {
  const diagnosed = targetedIntentAssessments(payload).map(item => item.actionability_refusal).filter(Boolean);
  const refusal = diagnosed.length === 1 ? diagnosed[0] : !diagnosed.length ? payload.actionability_refusal : null;
  const scope = refusal?.evidence_scope;
  if (!scope?.evaluated_start || !scope?.evaluated_end) return "";
  const label = payload.preselection_window_refusals?.length
    ? "Fenêtre de référence du diagnostic" : "Plage évaluée";
  return `${label} : ${refusalRangeLabel(scope.evaluated_start, scope.evaluated_end, timeZone)}.`;
}

// Display stored evidence only: a missing scope is never replaced by requested
// hours, and a missing collection timestamp is never replaced by the current time.
function refusalEvidenceSummary(payload, timeZone) {
  const aware = value => typeof value === "string" && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
  const weather = {...(payload.refusal_weather || {}), ...(payload.weather_trust || {}), ...(payload.weather_context || {})};
  const simulated = globalThis.NightMeritPresentation?.simulatedWeather(weather);
  const retrieved = weather.retrieved_at_utc || payload.refusal_weather?.retrieved_at_utc || payload.weather_retrieved_at;
  const collected = aware(retrieved)
    ? `${simulated ? "Données météo simulées datées du" : "Prévisions collectées le"} ${refusalTimeLabel(retrieved, timeZone)}${weather.provider ? ` · ${weather.provider}` : ""}.`
    : "Heure de collecte des prévisions non disponible dans cette analyse.";
  const assessments = targetedIntentAssessments(payload);
  const diagnosed = assessments.filter(item => item.actionability_refusal);
  const entries = payload.refusal_evidence || (diagnosed.length ? diagnosed.map(item => {
    const refusal = item.actionability_refusal;
    return {display_name: item.label || item.filter_type, filter_type: null,
      evaluated_start: refusal.evidence_scope?.evaluated_start, evaluated_end: refusal.evidence_scope?.evaluated_end,
      refusal_stage: refusal.refusal_stage, best_productive_window_minutes: refusal.best_productive_window_minutes,
      required_continuous_minutes: refusal.required_continuous_minutes, losses: refusal.productivity_breakdown?.losses};
  }) : payload.actionability_refusal ? [{
    evaluated_start: payload.actionability_refusal.evidence_scope?.evaluated_start,
    evaluated_end: payload.actionability_refusal.evidence_scope?.evaluated_end,
    refusal_stage: payload.actionability_refusal.refusal_stage,
    best_productive_window_minutes: payload.actionability_refusal.best_productive_window_minutes,
    required_continuous_minutes: payload.actionability_refusal.required_continuous_minutes,
    losses: payload.actionability_refusal.productivity_breakdown?.losses,
  }] : []);
  const names = {cloud:"nuages",humidity:"humidité",wind:"vent",moon:"lumière de la Lune",altitude:"faible hauteur de la cible"};
  const rows = entries.map(item => {
    const bounded = aware(item.evaluated_start) && aware(item.evaluated_end)
      && Date.parse(item.evaluated_end) > Date.parse(item.evaluated_start);
    const range = bounded ? `Horaires évalués : ${refusalRangeLabel(item.evaluated_start, item.evaluated_end, timeZone)}.`
      : "Horaires évalués non disponibles : aucune cause météo n’est déduite pour vos horaires.";
    let factors;
    if (!bounded) factors = "Le diagnostic ne conserve aucune plage évaluée dans votre disponibilité.";
    else if (item.refusal_stage === "continuous_window_too_short" && Number.isFinite(item.best_productive_window_minutes) && Number.isFinite(item.required_continuous_minutes)) {
      factors = `Créneau favorable trop court : ${Math.floor(item.best_productive_window_minutes)} min continues, pour un minimum de ${Math.ceil(item.required_continuous_minutes)} min. Ce refus n’est pas attribué aux seuls facteurs météo.`;
    } else if (item.refusal_stage === "no_productive_slice") {
      const limiting = Object.entries(item.losses || {}).filter(([key,value]) => names[key] && Number.isFinite(value) && value > 0)
        .sort((a,b)=>b[1]-a[1]).map(([key])=>names[key]);
      factors = limiting.length ? `Facteurs limitants dans le calcul : ${limiting.join(", ")}.`
        : "Facteurs limitants non conservés dans ce diagnostic.";
    } else factors = "La cause précise ne peut pas être attribuée à la météo avec ce diagnostic.";
    const factorNames = bounded && item.refusal_stage === "no_productive_slice"
      ? Object.entries(item.losses || {}).filter(([key,value])=>names[key] && Number.isFinite(value) && value > 0).map(([key])=>names[key]) : [];
    return {label:[item.display_name, item.filter_type === "Ha" ? "Hα" : item.filter_type].filter(Boolean).join(" · "),range,factors,factorNames};
  });
  return {collected,rows};
}

function preselectionRefusalSummary(payload, timeZone) {
  const refusals = Array.isArray(payload.preselection_window_refusals) ? payload.preselection_window_refusals : [];
  return refusals.flatMap(refusal => refusalEvidenceSummary({
    actionability_refusal: refusal,
  }, timeZone).rows);
}

function renderRefusalEvidence(container, payload, timeZone, {includeRange = true} = {}) {
  if (!container?.replaceChildren) return;
  container.replaceChildren(); container.hidden = false;
  const evidence = refusalEvidenceSummary(payload, timeZone);
  const heading = document.createElement("h3"); heading.textContent = "Bilan du refus"; container.append(heading);
  const collected = document.createElement("p"); collected.className = "field-note"; collected.textContent = evidence.collected; container.append(collected);
  const appendRow = (parent,row) => {
    if (row.label) {const title=document.createElement("strong");title.textContent=row.label;parent.append(title);}
    if (includeRange) {const range=document.createElement("p");range.textContent=row.range;parent.append(range);}
    const factors=document.createElement("p");factors.textContent=row.factors;parent.append(factors);
  };
  if (evidence.rows.length > 1) {
    const common = [...new Set(evidence.rows.map(row=>row.range))];
    if (includeRange) {const range=document.createElement("p");range.textContent=common.length===1 ? common[0] : "Horaires évalués : plusieurs plages distinctes, à consulter par cible et filtre ci-dessous.";container.append(range);}
    const factors=[...new Set(evidence.rows.flatMap(row=>row.factorNames))];
    const explanation=document.createElement("p");explanation.textContent=factors.length
      ? `Facteurs limitants rencontrés selon les prises de vue : ${factors.join(", ")}.`
      : "Les contraintes sont détaillées pour chaque prise de vue ci-dessous.";container.append(explanation);
    const details=document.createElement("details"), summary=document.createElement("summary");
    summary.textContent=`Voir les horaires et facteurs par cible et filtre (${evidence.rows.length})`;
    details.append(summary); for (const row of evidence.rows) {const group=document.createElement("div");group.className="refusal-summary-row";appendRow(group,row);details.append(group);} container.append(details);
  } else if (evidence.rows.length) appendRow(container,evidence.rows[0]);
  else {const note=document.createElement("p");note.textContent="Aucun diagnostic météo précis n’est disponible pour expliquer ce refus.";container.append(note);}
  const windows = preselectionRefusalSummary(payload, timeZone);
  if (windows.length) {
    const note=document.createElement("p");
    note.textContent=`${windows.length} fenêtre${windows.length > 1 ? "s" : ""} examinée${windows.length > 1 ? "s" : ""} dans vos horaires, après réservation de la préparation et des flats. Le diagnostic du filtre ci-dessus conserve une fenêtre de référence ; il ne décrit pas à lui seul toute la recherche.`;
    container.append(note);
    const details=document.createElement("details"), summary=document.createElement("summary");
    summary.textContent=`Voir les plages examinées avant le choix du filtre (${windows.length})`;
    details.append(summary);
    for (const row of windows) {
      const group=document.createElement("div");group.className="refusal-summary-row";
      // Show the recorded range even in views that hide the main diagnostic range.
      const range=document.createElement("p");range.textContent=row.range;group.append(range);
      const factors=document.createElement("p");factors.textContent=row.factors;group.append(factors);
      details.append(group);
    }
    container.append(details);
  }
  const help=document.createElement("details"), summary=document.createElement("summary"), note=document.createElement("p");
  summary.textContent="Comment lire ces informations ?";
  note.textContent="Les facteurs décrivent la meilleure portion du calcul, sans désigner une cause physique unique. La collecte indique quand les données ont été récupérées, pas une mesure du ciel sur place. Une information non conservée n’est pas reconstituée. Les détails et seuils du calcul restent dans « Comprendre le résultat ».";
  help.append(summary,note);container.append(help);
}

function simpleProductivityRefusal(payload) {
  const assessments = targetedIntentAssessments(payload);
  const refusal = assessments.length === 1 ? assessments[0].actionability_refusal
    : !assessments.length ? payload.actionability_refusal : null;
  if (!refusal || refusal.status !== "constraints_refusal" || refusal.conclusion !== "no_productive_window") return null;
  if (refusal.evidence_scope && !refusal.evidence_scope.evaluated_start) {
    return ["Aucun créneau dans vos horaires", "La fenêtre trouvée est en dehors de votre disponibilité."];
  }
  if (refusal.refusal_stage === "no_productive_slice") {
    const forecast = refusalForecastMessage(payload);
    const losses = refusal.productivity_breakdown?.losses;
    if (appliedUiMode === "simple" && forecast?.overcast && Number.isFinite(losses?.cloud) && losses.cloud > 0
        && !globalThis.NightMeritPresentation?.simulatedWeather(payload.refusal_weather)) {
      return ["Trop de nuages sur le créneau évalué",
        "Les prévisions annoncent un ciel entièrement couvert sur la plage évaluée. Les nuages limitent les conditions pour photographier cette cible : aucun créneau exploitable n’a été trouvé. Réessayez lorsque les prévisions évoluent. Aucune séance photo ni aucun temps de pose n’a été ajouté."];
    }
    return ["Pas de séance photo recommandée", "Aucun moment assez favorable n’a été retenu sur la plage évaluée."];
  }
  if (refusal.refusal_stage === "continuous_window_too_short"
      && Number.isFinite(refusal.best_productive_window_minutes) && Number.isFinite(refusal.required_continuous_minutes)) {
    return ["Le créneau favorable est trop court",
      `${Math.floor(refusal.best_productive_window_minutes)} minutes favorables d’affilée ont été trouvées. Il en faut au moins ${Math.ceil(refusal.required_continuous_minutes)} minutes pour proposer une séance.`];
  }
  return null;
}

function refusalForecastMessage(payload, timeZone = null) {
  if (!intentsRefusedForProductiveWindow(payload)) return null;
  const forecast = payload.refusal_weather;
  if (!forecast || !Number.isFinite(forecast.cloud_cover_min)
      || !Number.isFinite(forecast.cloud_cover_max)
      || forecast.cloud_cover_min < 0 || forecast.cloud_cover_max > 100
      || forecast.cloud_cover_min > forecast.cloud_cover_max) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}):\d{2}(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
  const start = iso.exec(forecast.window_start || "");
  const end = iso.exec(forecast.window_end || "");
  const retrieved = iso.exec(forecast.retrieved_at_utc || "");
  if (!start || !end || !retrieved || !forecast.provider) return null;
  const stamp = match => refusalTimeLabel(match[0], timeZone);
  const sameDay = start[1] === end[1] && start[2] === end[2] && start[3] === end[3] && start[5] === end[5];
  const range = timeZone ? `du ${stamp(start)} au ${stamp(end)} · ${timeZone}` : sameDay
    ? `le ${start[3]}.${start[2]}.${start[1]}, de ${start[4]} à ${end[4]} (UTC${start[5] === "Z" ? "" : start[5]})`
    : `du ${stamp(start)} au ${stamp(end)}`;
  const low = Math.round(forecast.cloud_cover_min), high = Math.round(forecast.cloud_cover_max);
  const clouds = low === high ? `${low} %` : `${low} à ${high} %`;
  const overcast = forecast.cloud_cover_min === 100 && forecast.cloud_cover_max === 100;
  const perimeter = forecast.window_kind === "availability_intersection"
    ? "la portion de la fenêtre candidate comprise dans votre disponibilité"
    : forecast.window_kind === "candidate_window" ? "la fenêtre candidate, qui peut dépasser votre disponibilité"
      : "la fenêtre météo archivée, dont le périmètre par rapport à votre disponibilité n’est pas enregistré";
  const sampling = forecast.sample_times?.length
    ? ` Échantillons horaires utilisés : ${forecast.sample_times.map(value => refusalTimeLabel(value, timeZone)).join(" ; ")}. Une heure partielle conserve la prévision horaire d’origine, sans interpolation.` : "";
  if (globalThis.NightMeritPresentation?.simulatedWeather(forecast)) {
    return {title:"Contexte météo simulé du refus", body:`Nuages simulés : ${clouds} sur ${perimeter} ${range}.`,
      details:globalThis.NightMeritPresentation.explanation, overcast};
  }
  return {
    title: overcast ? "Ciel couvert prévu sur le créneau évalué" : "Créneau insuffisant pour ce projet",
    body: `Nuages prévus : ${clouds} sur ${perimeter} ${range}. Prévisions récupérées le ${stamp(retrieved)}. Actualisez-les avant une nouvelle séance.`,
    details: `Source : ${forecast.provider}. Il s’agit de prévisions, pas d’une mesure du ciel sur place. Ce contexte météo ne désigne pas la cause physique du refus.${sampling}`,
    overcast,
  };
}

function intentEligibilityRefusalMessage(payload, timeZone = null) {
  const assessments = targetedIntentAssessments(payload);
  const forecast = refusalForecastMessage(payload, timeZone);
  const diagnosed = assessments.filter(item => item.actionability_refusal);
  if (diagnosed.length) {
    const summaries = diagnosed.map(item => {
      const refusal = item.actionability_refusal;
      const [title, detail, breakdown] = actionabilityRefusalMessage(refusal, timeZone);
      const label = item.label || item.filter_type || item.acquisition_intent_id;
      const summary = refusal.evidence_scope && !refusal.evidence_scope.evaluated_start ? detail
        : refusal.refusal_stage === "no_productive_slice"
        ? `Aucune tranche évaluée dans votre disponibilité n’atteint le seuil de productivité. Une mission exige au moins ${Math.ceil(refusal.required_continuous_minutes)} minutes productives continues.`
        : refusal.refusal_stage === "continuous_window_too_short"
          ? `Des tranches sont productives, mais la meilleure durée continue est de ${Math.floor(refusal.best_productive_window_minutes)} min ; il faut au moins ${Math.ceil(refusal.required_continuous_minutes)} min.`
          : detail;
      return {title, summary: `${label} : ${summary}`, detail: `${label} : ${detail}${breakdown ? `\n${breakdown}` : ""}`};
    });
    const undiagnosed = assessments.filter(item => !item.actionability_refusal);
    return [
      assessments.length === 1 ? summaries[0].title : "Aucune prise de vue réalisable pour ce projet",
      `Votre projet est conservé. ${summaries.map(item => item.summary).join(" ")}${undiagnosed.length ? " D’autres prises de vue ont des motifs distincts ; consultez les détails." : ""}`,
      summaries.map(item => item.detail).join("\n")
        + undiagnosed.map(item => `\n${item.label || item.acquisition_intent_id} : ${(item.reason_codes || []).join(", ")}. Diagnostic détaillé non disponible.`).join("")
        + (forecast ? `\n\nContexte des prévisions, sans attribution de la cause : ${forecast.body} ${forecast.details}` : ""),
    ];
  }
  const missingDiagnostic = "La durée productive calculée, l’étape du refus et le bilan des facteurs n’ont pas été conservés dans cette analyse. Les prévisions seules ne permettent pas d’établir la cause physique du refus.";
  if (forecast) return [forecast.title, forecast.body, `${missingDiagnostic} ${forecast.details}`];
  if (intentsRefusedForProductiveWindow(payload)) {
    const names = assessments.map(item => item.label || item.filter_type).filter(Boolean).join(", ");
    return ["Créneau insuffisant pour ce projet",
      `Votre projet est bien enregistré. Sur la plage choisie, NightMerit ne trouve pas de créneau suffisamment productif${names ? ` pour ${names}` : ""}. Vous pouvez revoir vos horaires ou refaire l’analyse lorsque les conditions évoluent, sans garantie de trouver un créneau adapté. Votre projet est conservé.`, missingDiagnostic];
  }
  const reasons = {
    intent_target_completed: "l’objectif de pose est déjà atteint",
    required_filter_unavailable: "le filtre requis n’est pas disponible pour le matériel choisi",
    insufficient_actionable_productive_window: "aucun créneau suffisamment productif sur la plage choisie",
    ambiguous_best_duration_window: "plusieurs créneaux restent à départager ; précisez vos horaires",
    intent_progress_evidence_insufficient: "l’avancement de cette prise de vue doit être renseigné",
    setup_capabilities_missing: "les capacités du matériel ne sont pas renseignées",
    productive_window_evidence_missing: "les données de créneau exploitable sont insuffisantes",
    weather_evidence_insufficient: "les données météo sont insuffisantes",
    filter_profile_evidence_insufficient: "les caractéristiques précises du filtre ne permettent pas de vérifier sa compatibilité",
    lunar_evidence_insufficient: "les données sur l’effet de la Lune sont insuffisantes",
  };
  const descriptions = assessments.map(item => {
    const details = (item.reason_codes || []).map(code => reasons[code]
      || "les données disponibles ne permettent pas de confirmer cette prise de vue");
    return `${item.label || item.filter_type || "Prise de vue"} : ${details.join(" ; ") || "raison non précisée"}.`;
  });
  return ["Aucune prise de vue réalisable pour ce projet",
    `Votre projet est conservé. ${descriptions.join(" ") || "Aucune prise de vue ne peut être confirmée avec les données actuelles."}`];
}

function creationRefusalMessage(payload, timeZone = null) {
  if (payload.creation_refusal === "no_eligible_acquisition_intent") return intentEligibilityRefusalMessage(payload, timeZone);
  if (payload.creation_refusal === "modern_mission_authorization_required" && payload.provenance === "discovery") {
    return ["Préparons votre premier projet", "Une cible a été repérée, mais aucune mission n’est encore prête. Un projet indique ce que vous souhaitez photographier, avec quel filtre et pendant combien de temps au total. Créez un projet pour une cible prise en charge par cette bêta, puis relancez l’analyse avec vos horaires conservés."];
  }
  return creationRefusalMessages[payload.creation_refusal]
    || ["Création de mission refusée", "La cause précise du refus n’est pas reconnue par cette version de l’interface."];
}

const actionabilityCauseLabels = Object.freeze({
  insufficient_actionable_productive_window: "aucune fenêtre productive continue n’atteint le seuil requis",
  productive_window_evidence_missing: "les preuves temporelles de fenêtre productive sont manquantes ou invalides",
});

function actionabilityRefusalMessage(refusal, timeZone = null) {
  const message = rawActionabilityRefusalMessage(refusal);
  if (refusal?.status !== "constraints_refusal") return message;
  const scope = refusal.evidence_scope;
  if (!scope) {
    if (!refusal.productivity_breakdown && !refusal.refusal_stage) return message;
    message[2] = `${message[2] || message[1] || ""} Périmètre du bilan non enregistré dans cette ancienne analyse : les tranches peuvent dépasser votre disponibilité. Ce bilan historique n’a pas été recalculé.`;
    return message;
  }
  const stamp = value => value ? refusalTimeLabel(value, timeZone) : "non précisé";
  const requested = scope.availability_start || scope.availability_end
    ? `Disponibilité demandée : ${scope.availability_start ? stamp(scope.availability_start) : "début sans borne imposée"} → ${scope.availability_end ? stamp(scope.availability_end) : "fin sans borne imposée"}.`
    : "Disponibilité sans bornes horaires imposées.";
  const bounds = `${requested}\nFenêtre candidate : ${stamp(scope.candidate_start)} → ${stamp(scope.candidate_end)}.`;
  if (!scope.evaluated_start || !scope.evaluated_end) {
    return ["Fenêtre hors de votre disponibilité", "La fenêtre candidate ne chevauche pas votre disponibilité. Aucune portion ne peut être utilisée pour cette mission.", bounds];
  }
  let detail = `${bounds}\nPortion évaluée dans votre disponibilité : ${stamp(scope.evaluated_start)} → ${stamp(scope.evaluated_end)}.`;
  if (scope.partial_slice_count > 0) {
    detail += ` ${scope.partial_slice_count} portion(s) raccourcie(s) aux bornes de votre disponibilité : score et bilan repris de leur tranche d’origine, sans nouveau calcul à la minute.`;
    detail += ` Tranche d’origine du meilleur score : ${stamp(scope.best_source_slice_start)} → ${stamp(scope.best_source_slice_end)}.`;
    for (let i = 1; i < message.length; i++) message[i] = message[i].replaceAll("tranches de 15 min", "portions de 15 min maximum");
  }
  message[2] = `${message[2] || ""}\n\n${detail}`.trim();
  return message;
}

function rawActionabilityRefusalMessage(refusal) {
  const title = "Aucun créneau suffisamment productif";
  if (!refusal || refusal.conclusion !== "no_productive_window") {
    return [title, partialMessages.no_productive_window[1]];
  }
  if (refusal.status === "constraints_refusal" && refusal.cause_code === "ambiguous_best_duration_window") {
    return ["Plusieurs créneaux à départager", "Plusieurs créneaux de même durée restent à départager. Précisez vos horaires pour poursuivre."];
  }
  const cause = actionabilityCauseLabels[refusal.cause_code]
    || (refusal.cause_code ? `cause moteur : ${refusal.cause_code}` : null);
  const breakdown = refusal.productivity_breakdown;
  if (refusal.status === "constraints_refusal" && refusal.refusal_stage === "no_productive_slice" && breakdown?.evaluated_slice_count === 0) {
    return ["Aucune tranche productive", "Le calcul ne contient aucune tranche évaluée. Aucun bilan chiffré des facteurs limitants n’est disponible."];
  }
  if (refusal.status === "constraints_refusal" && refusal.refusal_stage === "no_productive_slice" && !breakdown) {
    return ["Aucune tranche productive", "Aucune tranche évaluée n’atteint le seuil de productivité. Le bilan détaillé des facteurs n’est pas disponible."];
  }
  if (
    refusal.status === "constraints_refusal"
    && refusal.refusal_stage === "no_productive_slice"
    && breakdown
  ) {
    const score = Math.round(breakdown.best_slice_score * 100);
    const threshold = Math.round(breakdown.productive_slice_threshold * 100);
    const tieCount = breakdown.best_slice_tie_count;
    const bestLabel = tieCount > 1
      ? `Une des ${tieCount} meilleures tranches`
      : "Meilleure tranche";
    const lossLabels = Object.freeze({
      cloud: "Nuages",
      moon: "Lune",
      altitude: "Altitude",
      humidity: "Humidité",
      wind: "Vent",
    });
    const losses = Object.entries(breakdown.losses || {})
      .filter(([name, value]) => lossLabels[name] && Number.isFinite(value) && value > 0)
      .sort((left, right) => right[1] - left[1])
      .map(([name, value]) => `${lossLabels[name]} : −${Math.round(value * 100)} points`);
    const lossText = losses.length ? ` ${losses.join(" · ")}.` : "";
    return [
      "Aucune tranche productive",
      `${bestLabel} : ${score} % — seuil requis : ${threshold} %.${lossText} Aucune des ${breakdown.evaluated_slice_count} tranches de 15 min n’atteint le seuil. Ce bilan décrit le calcul pour cette tranche, pas une cause physique unique du refus.`,
    ];
  }
  if (
    refusal.status === "constraints_refusal"
    && refusal.refusal_stage === "continuous_window_too_short"
    && Number.isFinite(refusal.best_productive_window_minutes)
    && Number.isFinite(refusal.required_continuous_minutes)
  ) {
    const foundMinutes = Math.max(0, Math.floor(refusal.best_productive_window_minutes));
    const requiredMinutes = Math.max(0, Math.ceil(refusal.required_continuous_minutes));
    const message = [
      "Fenêtre productive trop courte",
      `Des tranches productives existent, mais la meilleure fenêtre continue après vos contraintes dure ${foundMinutes} min. Seuil requis : ${requiredMinutes} min.`,
    ];
    if (breakdown) {
      const names = {cloud:"Nuages",moon:"Lune",altitude:"Altitude",humidity:"Humidité",wind:"Vent"};
      const losses = Object.entries(breakdown.losses || {}).filter(([name, value]) => names[name] && Number.isFinite(value) && value > 0)
        .map(([name, value]) => `${names[name]} : −${Math.round(value * 100)} points`).join(" · ");
      message.push(`${breakdown.productive_slice_count} tranches productives sur ${breakdown.evaluated_slice_count} évaluées. Meilleure tranche : ${Math.round(breakdown.best_slice_score * 100)} % ; seuil : ${Math.round(breakdown.productive_slice_threshold * 100)} %.${losses ? ` Bilan calculé pour cette tranche : ${losses}.` : ""} Ce bilan ne désigne pas une cause physique unique du refus.`);
    } else {
      message.push("Le bilan détaillé des facteurs n’est pas disponible.");
    }
    return message;
  }
  if (
    refusal.status === "constraints_refusal"
    && Number.isFinite(refusal.best_productive_window_minutes)
    && Number.isFinite(refusal.required_continuous_minutes)
  ) {
    const foundMinutes = Math.max(0, Math.floor(refusal.best_productive_window_minutes));
    const requiredMinutes = Math.max(0, Math.ceil(refusal.required_continuous_minutes));
    const causeText = cause ? ` Cause : ${cause}.` : "";
    return [
      title,
      `Meilleure fenêtre trouvée : ${foundMinutes} min. Seuil requis : ${requiredMinutes} min.${causeText}`,
    ];
  }
  const causeText = cause ? ` Indication du moteur : ${cause}.` : "";
  return [
    title,
    `La cause précise n’est pas établie : les preuves disponibles sont insuffisantes.${causeText}`,
  ];
}

// Inverse of hoursToIsoDuration: UI emits integer hours and/or minutes only.
function isoAvailabilityMinutes(value) {
  if (typeof value !== "string") return null;
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?$/.exec(value);
  if (!match || match[0] !== value || (!match[1] && !match[2])) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const total = hours * 60 + minutes;
  return Number.isSafeInteger(hours) && Number.isSafeInteger(minutes)
    && minutes < 60 && Number.isSafeInteger(total) && total > 0 ? total : null;
}

// A duration cap below the explicitly required continuous time is a proven
// user constraint. Other refusal diagnostics do not establish availability as cause.
function canEditRefusedAvailability(payload) {
  const refusal = payload.actionability_refusal;
  const minutes = isoAvailabilityMinutes(state.availability?.duration);
  return payload.status === "no_productive_window"
    && state.availability?.mode === "duration"
    && Number.isFinite(minutes) && minutes > 0
    && refusal?.status === "constraints_refusal"
    && refusal.refusal_stage === "continuous_window_too_short"
    && Number.isFinite(refusal.required_continuous_minutes)
    && minutes < refusal.required_continuous_minutes;
}

// Presentation only: use recorded statuses and diagnostics, never infer a score or cause.
function projectContinuationAdvice(payload) {
  if (!Array.isArray(payload.project_comparison) || payload.status === "available"
      || pendingIntentChoice(payload)) return null;
  const projects = payload.project_comparison;
  const rows = projects.flatMap(project => project.filters || []);
  const missing = !projects.length || projects.some(project => !project.filters?.length)
    || rows.some(row => !["completed", "to_complete"].includes(row.status));
  const completed = rows.some(row => row.status === "completed");
  if (payload.status === "no_candidate" && !rows.some(row => row.status === "to_complete")) {
    const lines = [];
    if (completed) lines.push(missing
      ? "Certains objectifs sont atteints ; d’autres prises de vue ont des données à compléter."
      : "Tous les objectifs renseignés des projets comparés sont atteints.");
    if (missing) lines.push("Vérifiez les objectifs et le temps acquis par filtre dans Mes projets. Une valeur manquante ne signifie pas zéro.");
    return {lines, actions: ["projects"], projectLabel: missing ? "Compléter mes projets" : "Voir mes projets"};
  }
  if (payload.status === "weather_refused") return {
    lines: ["La décision météo refuse cette recherche. Consultez les horaires et les facteurs évalués ci-dessous. Vous pourrez actualiser les prévisions lorsqu’elles évoluent, sans garantie de créneau favorable."],
    actions: ["refresh", "projects"],
  };
  const assessments = targetedIntentAssessments(payload);
  const codes = new Set(assessments.flatMap(item => item.reason_codes || []));
  const lines = [], actions = [];
  if (payload.status === "no_productive_window" || codes.has("insufficient_actionable_productive_window")) {
    const refusal = payload.actionability_refusal;
    const short = refusal?.refusal_stage === "continuous_window_too_short"
      && Number.isFinite(refusal.best_productive_window_minutes)
      && Number.isFinite(refusal.required_continuous_minutes);
    lines.push(short
      ? `La meilleure durée productive continue est de ${Math.floor(refusal.best_productive_window_minutes)} min ; le minimum requis est de ${Math.ceil(refusal.required_continuous_minutes)} min.`
      : "Aucun créneau suffisamment productif n’a été retenu dans les conditions évaluées. Ce résultat ne désigne pas à lui seul une cause météo.");
    lines.push("Vous pouvez revoir vos horaires, sans garantie de trouver un créneau adapté. Aucun horaire ne sera modifié automatiquement.");
    actions.push("hours", "refresh");
  }
  if (codes.has("required_filter_unavailable") || codes.has("setup_capabilities_missing")) {
    if (codes.has("required_filter_unavailable")) lines.push("Le filtre requis n’est pas disponible pour le matériel déclaré. Vérifiez votre matériel avant de relancer l’analyse.");
    if (codes.has("setup_capabilities_missing")) lines.push("Les capacités du matériel ne sont pas renseignées. Vérifiez votre matériel avant de relancer l’analyse.");
    actions.push("equipment");
  }
  if (codes.has("intent_progress_evidence_insufficient")) {
    lines.push("Le temps acquis de certaines prises de vue doit être renseigné dans Mes projets.");
    actions.push("projects");
  }
  if (!lines.length) lines.push("Aucun projet n’a pu être proposé avec les données actuelles. Le motif peut varier selon le projet et le filtre : consultez « Comprendre le résultat » avant de modifier vos réglages.");
  else lines.push("Ces indications concernent les motifs enregistrés ; d’autres prises de vue peuvent avoir des motifs différents. Consultez les détails par projet et filtre.");
  if (!actions.includes("projects")) actions.push("projects");
  return {lines, actions: [...new Set(actions)]};
}

// A refusal return is a transient UI context, never an archived/new decision.
function returnToRefusedSearch(view) {
  state.refusedSearchResume ||= {siteFingerprint: decisionSiteFingerprint()};
  setView(view);
}

function renderSearchResume() {
  const box = document.querySelector("#search-resume");
  if (!box) return;
  box.replaceChildren(); box.hidden = true;
  if (!state.refusedSearchResume || state.view !== "availability") return;
  const value = id => document.querySelector(`#${id}`)?.value || "";
  const stamp = raw => {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(raw);
    return match ? `${match[3]}.${match[2]}.${match[1]} à ${match[4]}` : "à renseigner";
  };
  const mode = document.querySelector('input[name="availability-mode"]:checked')?.value;
  const start = value("availability-start"), end = value("availability-end");
  const rollover = mode === "fixed_window" ? fixedWindowRolloverDate(start, end) : null;
  const endLabel = rollover ? `${rollover.slice(8, 10)}.${rollover.slice(5, 7)}.${rollover.slice(0, 4)} à ${end.slice(11, 16)}` : stamp(end);
  const durationInput = value("availability-duration");
  const durationLabel = hoursToIsoDuration(durationInput) ? `${durationInput} h` : "à renseigner";
  const hours = {all_night: "Toute la nuit", duration: `Durée souhaitée : ${durationLabel}`,
    start_and_duration: `Début : ${stamp(start)} · Durée souhaitée : ${durationLabel}`,
    until: `Fin : ${stamp(end)}`, fixed_window: `Du ${stamp(start)} au ${endLabel}`};
  const minutes = id => {
    const raw = value(id), n = Number(raw);
    return raw !== "" && Number.isInteger(n) && n >= 0 && n <= 240 ? `${n} min` : "à corriger";
  };
  const site = state.configurationDraft?.site;
  const sameSavedSite = site?.latitude === state.configuration?.site?.latitude
    && site?.longitude === state.configuration?.site?.longitude;
  const zone = sameSavedSite ? currentSiteTimezone() : null;
  const choice = state.compareProjects ? "Comparaison de mes projets"
    : state.discoveryMode ? "Recherche d’une nouvelle cible"
      : state.selectedProjectId ? `Projet : ${readableTargetName(state.selectedProjectId)}` : "Projet ou recherche à choisir";
  const heading = document.createElement("h3"); heading.textContent = "Reprendre ma recherche";
  box.append(heading);
  const lines = [choice, `Site : ${site?.name || "à confirmer"}${zone ? ` · ${zone}` : " · fuseau à confirmer"}`,
    `Horaires saisis : ${hours[mode] || "à renseigner"}${zone && mode !== "all_night" && mode !== "duration" ? ` (${zone})` : ""}`,
    `Préparation : ${minutes("availability-preparation-minutes")} · Flats : ${minutes("availability-flats-minutes")}`];
  if (state.refusedSearchResume.siteFingerprint !== decisionSiteFingerprint()) {
    lines.push("Le site ou son fuseau a changé. Renseignez ou vérifiez vos horaires pour ce site.");
  }
  const filterConfirmation = state.refusedSearchResume.filterSaveConfirmation;
  if (filterConfirmation && filterConfirmation.configuration === state.configuration
      && filterConfirmation.revision === state.configuration.profile_revision
      && configurationDraftMatchesSaved()) lines.push("Votre matériel et vos choix de filtres sont enregistrés. Votre recherche n’a pas été relancée.");
  if (!configurationDraftMatchesSaved()) lines.push("Configuration modifiée : enregistrez vos réglages avant de relancer l’analyse.");
  for (const line of lines) {
    const p = document.createElement("p"); p.textContent = line; box.append(p);
  }
  const action = document.createElement("p"); action.id = "search-resume-action";
  const link = document.createElement("a");
  link.href = "#request-recommendation";
  link.textContent = "Aller au bouton de recherche";
  link.addEventListener("click", event => {
    event.preventDefault();
    if (state.view !== "availability" || !link.isConnected) return;
    const button = document.querySelector("#request-recommendation");
    if (!button || !button.getClientRects().length) return;
    button.scrollIntoView({block: "center"});
    button.focus({preventScroll: true});
  });
  box.append(action, link);
  box.hidden = false;
  refreshSearchResumeAction();
}

// The beginner adapter may rename the submit button after the summary renders.
// Update only changed text so its presentation observer remains idempotent.
function refreshSearchResumeAction() {
  const action = document.querySelector("#search-resume-action");
  const label = document.querySelector("#request-recommendation")?.textContent?.trim();
  if (!action || !label) return;
  const text = `Vérifiez vos réglages, puis utilisez « ${label} » ci-dessous pour réévaluer les conditions météo et votre créneau. Le précédent refus n’a pas été réévalué.`;
  if (action.textContent !== text) action.textContent = text;
}

function renderProjectContinuation(payload) {
  const container = document.querySelector("#message-continuation");
  if (!container) return;
  container.replaceChildren(); container.hidden = true;
  const advice = projectContinuationAdvice(payload);
  if (!advice) return;
  const heading = document.createElement("h3"); heading.textContent = "Comment continuer ?";
  container.append(heading);
  for (const line of advice.lines) {
    const p = document.createElement("p"); p.textContent = line; container.append(p);
  }
  const actions = document.createElement("div"); actions.className = "message-actions";
  const labels = {projects: advice.projectLabel || "Voir mes projets", hours: "Revoir mes horaires",
    equipment: "Vérifier mon matériel", refresh: "Actualiser l’analyse"};
  for (const action of advice.actions) {
    const button = document.createElement("button"); button.type = "button";
    button.className = "secondary-button"; button.dataset.continuationAction = action;
    button.textContent = labels[action];
    button.addEventListener("click", () => {
      if (guardUnresolvedAcceptance()) return;
      if (action === "projects") navigateGuidedProjects();
      else if (action === "hours") returnToRefusedSearch("availability");
      else if (action === "equipment") returnToRefusedSearch("equipment");
      else ui.retry.click();
    });
    actions.append(button);
  }
  container.append(actions);
  const note = document.createElement("p"); note.className = "field-note";
  note.textContent = "Vos projets sont conservés. Cette recherche n’ajoute aucun plan, séance ni crédit.";
  container.append(note); container.hidden = false;
  // Only hide the existing retry when this panel supplies its replacement.
  // Otherwise preserve the caller’s choice (including completed-project refusals).
  if (advice.actions.includes("refresh")) ui.retry.hidden = true;
  if (advice.actions.includes("hours")) document.querySelector("#message-edit-availability").hidden = true;
}

function showTonightUnavailable(payload) {
  if (payload.project_comparison) renderProjectComparison(payload, document.querySelector('#message-state'));
  else document.querySelector('#message-state .project-comparison')?.remove?.();
  if (payload.status === 'no_candidate' && payload.project_comparison &&
      !payload.project_comparison.some(project => project.filters.some(row => row.status === 'to_complete'))) {
    const advice = projectContinuationAdvice(payload);
    showMessage('Aucun projet à avancer avec les données actuelles',
      advice.lines.join(' '), {kicker: 'Bilan des projets', retry: false});
    renderProjectContinuation(payload);
    return;
  }
  const timeZone = refusalSiteTimezone(payload);
  const candidateMessage = payload.status === "no_candidate" ? noCandidateMessage(payload, timeZone) : null;
  const productiveRefusal = payload.status === "no_productive_window";
  const creationRefused = payload.status === "no_mission" && Boolean(payload.creation_refusal);
  const [title, technical, detailed] = candidateMessage || (payload.status === "weather_refused"
    ? [payload.weather_decision.presentation.label, payload.weather_decision.presentation.summary]
    : productiveRefusal
    ? actionabilityRefusalMessage(payload.actionability_refusal, timeZone)
    : creationRefused
    ? creationRefusalMessage(payload, timeZone)
    : partialMessages[payload.status] || ["Décision indisponible", "Aucune recommandation exploitable."]);
  const forecast = refusalForecastMessage(payload, timeZone);
  const shortWindow = payload.actionability_refusal?.refusal_stage === "continuous_window_too_short";
  // Navigation choices do not imply that different hours or a target will succeed.
  const chosen = state.selectedProjectId;
  const offerAlternatives = Boolean(chosen) && (["no_candidate", "no_productive_window", "weather_refused"].includes(payload.status)
    || intentsRefusedForProductiveWindow(payload));
  const editAvailability = offerAlternatives || canEditRefusedAvailability(payload) || (intentsRefusedForProductiveWindow(payload) && !forecast?.overcast);
  const body = creationRefused
    ? technical
    : productiveRefusal
    ? shortWindow
      ? `Le créneau utilisable est trop court pour lancer une mission. Réessayez plus tard si les conditions évoluent.${editAvailability ? " Vous pouvez revoir votre disponibilité, sans garantie de trouver un créneau suffisant." : ""}`
      : "Aucun créneau ne permet de lancer une mission dans les conditions évaluées. Réessayez plus tard lorsque les prévisions évoluent."
    : `${technical} Réessayez plus tard lorsque les données ou les conditions évoluent.`;
  const simpleTitle = appliedUiMode === "simple" && productiveRefusal
    ? (shortWindow ? "Le créneau disponible est trop court" : "Aucun créneau adapté à vos horaires")
    : title;
  const concise = simpleProductivityRefusal(payload);
  const conciseBody = concise ? `${chosen ? `Cible choisie : ${readableTargetName(chosen)}. ` : ""}${concise[1]} Votre projet est conservé.${offerAlternatives ? " Vous pouvez modifier vos horaires ou chercher une autre cible." : " Réessayez plus tard si les conditions évoluent."}` : null;
  showMessage(appliedUiMode === "simple" && concise ? concise[0] : simpleTitle, conciseBody || (chosen
    ? `Cible choisie : ${readableTargetName(chosen)}. ${body} Votre projet est conservé.${offerAlternatives ? " Vous pouvez modifier vos horaires ou chercher une autre cible, sans garantie de créneau disponible." : " Votre choix est conservé ; aucune autre cible ne le remplace."}`
    : body), { kicker: "Analyse terminée" });
  if (globalThis.NightMeritPresentation?.demoEnabled) {
    showMessage(simpleTitle, "Aucune mission n’a été autorisée avec les conditions simulées. Vérifiez les contraintes indiquées dans les détails, vos horaires et votre matériel. Aucune séance ni pose n’a été ajoutée.", {kicker:"Analyse de démonstration terminée"});
  }
  const range = document.querySelector("#message-window");
  if (range) {
    range.textContent = refusalEvaluatedRange(payload, timeZone);
    range.hidden = !range.textContent;
  }
  if (typeof renderRefusalEvidence === "function" && (payload.actionability_refusal || payload.refusal_weather || targetedIntentAssessments(payload).some(item => item.actionability_refusal))) {
    renderRefusalEvidence(document.querySelector("#message-refusal-evidence"), payload, timeZone, {includeRange: !range?.textContent});
  }
  text("#message-technical", candidateMessage?.[2] || detailed || forecast?.details || technical);
  const details = document.querySelector("#message-details");
  details.hidden = false;
  details.open = appliedUiMode === "pro";
  const needsProject = creationRefused && payload.provenance === "discovery"
    && payload.creation_refusal === "modern_mission_authorization_required";
  document.querySelector("#message-create-project").hidden = !needsProject;
  ui.retry.hidden = needsProject;
  ui.retry.textContent = payload.creation_refusal === "no_eligible_acquisition_intent"
    ? "Actualiser les prévisions" : "Réessayer plus tard";
  document.querySelector("#message-edit-availability").hidden = !editAvailability;
  document.querySelector("#message-discover-targets").hidden = !offerAlternatives;
  document.querySelector("#message-altitude-guidance").hidden = !chosen || payload.target_refusal?.code !== "target_below_minimum_altitude";
  if (offerAlternatives) ui.retry.textContent = "Actualiser l’analyse";
  renderProjectContinuation(payload);
}

function showMessage(title, body, { kicker = "Décision indisponible", retry = true } = {}) {
  const continuation = document.querySelector("#message-continuation");
  if (continuation) {continuation.hidden = true; continuation.replaceChildren();}
  const range = document.querySelector("#message-window");
  if (range) range.hidden = true;
  const evidence = document.querySelector("#message-refusal-evidence");
  if (evidence) {evidence.hidden = true; evidence.replaceChildren?.();}
  const altitudeButton = document.querySelector("#message-altitude-guidance");
  if (altitudeButton) altitudeButton.hidden = true;
  const details = document.querySelector("#message-details");
  const createProject = document.querySelector("#message-create-project");
  if (createProject) createProject.hidden = true;
  if (details) details.hidden = true;
  const editAvailability = document.querySelector("#message-edit-availability");
  if (editAvailability) editAvailability.hidden = true;
  const discoverTargets = document.querySelector("#message-discover-targets");
  if (discoverTargets) discoverTargets.hidden = true;
  ui.retry.textContent = "Réessayer";
  text("#message-kicker", kicker);
  text("#message-title", title);
  text("#message-body", body);
  ui.retry.hidden = !retry;
  ui.addObservationMessage.hidden = !state.currentDecision?.decision_id;
  show("message");
}

function setCurrentFieldObservationDecision(decision) {
  state.currentDecision = decision?.decision_id ? decision : null;
  state.currentDecisionSiteFingerprint = state.currentDecision ? decisionSiteFingerprint() : null;
  if (state.currentDecision) text("#current-decision-site-warning", "");
  ui.addObservationMessage.hidden = true;
  ui.addObservationDecision.hidden = true;
  syncFieldObservationContext();
}

function normalizeError(response, payload) {
  const detail = payload?.detail;
  if (payload?.error === "user_profile_unavailable") {
    return ["Configuration requise", "NightMerit doit relire votre configuration avant de préparer la nuit."];
  }
  if (response.status === 503) {
    if (detail?.code === "search_forecast_history_unavailable") {
      return ["Prévisions non conservées", "L’archivage des prévisions utilisées n’a pas abouti. Vérifiez l’accès au dossier, l’espace disponible et la limite des archives (512 recherches, 32 Mio). Aucune recommandation n’est validée par cette recherche."];
    }
    if (detail?.code === "analysis_history_unavailable") {
      return ["Analyse non conservée", "L’enregistrement de cette analyse n’a pas abouti. Vos relevés restent intacts. Vérifiez l’espace disponible ou l’accès au dossier de données avant de réessayer."];
    }
    if (detail?.code === "weather_unavailable") {
      return ["Météo temporairement indisponible", "NightMerit ne peut pas encore lire les conditions de votre site. Réessayez dans un instant."];
    }
    if (detail?.code === "weather_invalid") {
      return ["Données météo rejetées", "NightMerit a reçu une réponse météo, mais ses contrôles de cohérence ont échoué. Aucune décision n’est calculée."];
    }
    if (detail?.code === "weather_insufficient") {
      return ["Prévisions météo insuffisantes", "La couverture reçue ne permet pas de préparer la nuit avec assez de données. Aucune décision n’est calculée."];
    }
    if (detail?.code === "weather_stale") {
      return ["Données météo trop anciennes", "Les données météo reçues dépassent la limite de fraîcheur de 90 minutes. NightMerit refuse de calculer une décision potentiellement trompeuse."];
    }
    if (detail?.code === "decision_invalid") {
      return ["Décision rejetée par sécurité", "NightMerit a détecté une contradiction interne et refuse d’afficher une recommandation potentiellement trompeuse."];
    }
    if (detail?.code === "location_timezone_unresolved") {
      return ["Fuseau horaire introuvable", "NightMerit ne peut pas relier ce site à un fuseau horaire fiable et refuse de calculer une nuit locale."];
    }
    return ["Prévisions temporairement indisponibles", "La prévision de cette nuit n’est pas accessible pour le moment. Réessayez dans un instant."];
  }
  if (response.status === 422) {
    const validationMessage = Array.isArray(detail)
      ? detail.map((item) => item.msg).filter(Boolean).join(" · ")
      : detail?.message;
    return ["Informations à vérifier", validationMessage || "Certaines informations nécessaires à la décision ne sont pas valides."];
  }
  return ["NightMerit n’a pas pu répondre", "Une erreur inattendue empêche la préparation de votre nuit."];
}

function acceptanceError(code, status) {
  if (["acquisition_intent_selection_required", "selected_acquisition_intent_not_viable", "selected_acquisition_intent_mismatch", "acquisition_intent_required_for_mission"].includes(code)) {
    return ["Cette prise de vue n’est plus disponible pour la cible. Actualisez la recommandation et choisissez à nouveau.", true];
  }
  if (code === "no_eligible_acquisition_intent") {
    return ["Aucune acquisition n’est recommandée pour cette cible cette nuit. Actualisez la recommandation.", true];
  }
  if (code === "decision_context_stale") {
    return ["Cette recommandation a expiré. Actualisez-la avant de choisir votre cible.", true];
  }
  if (code === "decision_context_not_found") {
    return ["Cette recommandation n’est plus disponible. Demandez une nouvelle recommandation.", true];
  }
  if (code === "selected_target_not_primary_recommendation") {
    return ["La cible affichée ne correspond plus à cette décision. Actualisez la recommandation.", true];
  }
  if (code === "selected_target_not_exposed_alternative") {
    return ["Cette alternative n’est plus disponible pour cette décision. Actualisez la recommandation.", true];
  }
  if (code === "acceptance_request_conflict") {
    return ["Cette tentative d’acceptation ne correspond plus au choix initial. Actualisez la recommandation.", true];
  }
  if (["selection_id_conflict", "mission_id_conflict", "acceptance_lineage_conflict"].includes(code)) {
    return ["NightMerit ne peut pas confirmer cette acceptation. Aucune mission n’est affichée.", true];
  }
  if (code === "decision_lineage_persistence_error") {
    return ["La mission n’a pas pu être enregistrée. Réessayez lorsque le stockage est disponible.", false];
  }
  if (code === "decision_acceptance_unavailable" || status === 503) {
    return ["L’acceptation est temporairement indisponible. Vous pourrez réessayer plus tard.", false];
  }
  if (status === 422) {
    return ["La demande d’acceptation n’est pas valide. Actualisez la recommandation.", true];
  }
  return ["L’acceptation n’a pas pu être confirmée. La recommandation reste affichée.", false];
}

async function retryPendingAcceptance() {
  const attempt = state.pendingAcceptanceAttempt;
  if (!attempt || state.pendingAcceptanceStorageInvalid) {
    showUnresolvedAcceptance();
    return;
  }
  if (state.acceptingRecommendation) return;
  const recoveryNavigationOwner = {attemptId: attempt.acceptance_request_id,
    view: state.view, revision: state.viewRevision || 0};
  state.acceptanceRecoveryNavigationOwner = recoveryNavigationOwner;
  const ownsNavigation = () => state.acceptanceRecoveryNavigationOwner === recoveryNavigationOwner
    && recoveryNavigationOwner.view === "unresolved_acceptance"
    && recoveryNavigationOwner.view === state.view
    && recoveryNavigationOwner.revision === (state.viewRevision || 0)
    && !state.pendingAcceptanceAttempt && !state.pendingAcceptanceStorageInvalid
    && !state.acceptanceRequestOwner;
  await acceptRecommendation({
    recoveryNavigationOwner,
    source: attempt.source,
    selectedCatalogKey: attempt.selected_catalog_key,
    expectedDecisionId: attempt.decision_id,
    triggerButton: ui.retryPendingAcceptance,
    selectedTarget: attempt.selected_catalog_key,
    acquisitionIntentId: attempt.acquisition_intent_id,
    attemptOverride: attempt,
  });
  // A resolved historical retry returns through the normal configuration cycle.
  if (ownsNavigation()) await loadConfiguration();
}

async function acceptRecommendation({
  source,
  selectedCatalogKey,
  expectedDecisionId,
  triggerButton,
  selectedTarget,
  acquisitionIntentId,
  attemptOverride = null,
  recoveryNavigationOwner = null,
}) {
  if (state.acceptingRecommendation) return;
  if (!recoveryNavigationOwner) state.acceptanceRecoveryNavigationOwner = null;
  const ownsRecoveryNavigation = () => !recoveryNavigationOwner
    || (state.acceptanceRecoveryNavigationOwner === recoveryNavigationOwner
      && recoveryNavigationOwner.attemptId === state.pendingAcceptanceAttempt?.acceptance_request_id
      && recoveryNavigationOwner.view === state.view
      && recoveryNavigationOwner.revision === (state.viewRevision || 0));
  const decision = state.currentDecision;
  const configurationGeneration = state.configurationGeneration;
  const siteGeneration = state.decisionSiteGeneration;
  const siteFingerprint = decisionSiteFingerprint();
  const isCurrent = () => configurationGeneration === state.configurationGeneration
    && siteGeneration === state.decisionSiteGeneration
    && siteFingerprint === decisionSiteFingerprint() && !state.decisionSiteReloadRequired
    && state.currentDecision === decision && decision?.decision_id === expectedDecisionId;
  if (!attemptOverride && state.acceptedMission) {
    if (
      acceptedMissionMatchesSite()
      && state.acceptedMission.decision_id === expectedDecisionId
      && state.acceptedMission.source === source
      && state.acceptedMission.selectedCatalogKey === selectedCatalogKey
    ) {
      renderMission(state.acceptedMission.mission);
      ui.mission.showModal();
    }
    return;
  }
  if (!attemptOverride) {
    if (state.acceptanceBlocked) return;
    if (!decision || state.currentDecision?.decision_id !== expectedDecisionId) {
      return;
    }
    const validPrimary = source === "primary_recommendation"
      && selectedCatalogKey === decision.catalog_key
      && (decision.target_decision_status === "recommended" || pendingIntentChoice(decision));
    const validAlternative = source === "alternative"
      && (decision.alternatives || []).some((alternative) => (
        alternative.catalog_key === selectedCatalogKey
        && alternative.target_decision_status === "viable"
      ));
    if (!validPrimary && !validAlternative) {
      state.acceptanceBlocked = true;
      showAcceptanceStatus("Cette cible n’est plus sélectionnable. Actualisez la recommandation.", { error: true });
      disableAcceptanceControls(true);
      return;
    }
    const subject = validPrimary ? decision : (decision.alternatives || []).find(
      (alternative) => alternative.catalog_key === selectedCatalogKey
    );
    const container = validPrimary ? ui.primaryIntentChoice
      : triggerButton?.closest(".alternative-card")?.querySelector(".intent-choice");
    acquisitionIntentId = chosenIntent(subject, container);
    if (acquisitionIntentId === undefined) {
      showAcceptanceStatus("Choisissez d’abord une prise de vue disponible pour créer la mission.", { error: true });
      restoreAcceptanceControls();
      return;
    }
  }
  let attempt;
  try {
    attempt = attemptOverride || acceptanceAttempt({
      decision_id: expectedDecisionId,
      source,
      selected_catalog_key: selectedCatalogKey,
      acquisition_intent_id: acquisitionIntentId,
    });
  } catch (_storageError) {
    showAcceptanceStatus(
      "La sélection ne peut pas être enregistrée de façon sûre dans ce navigateur. Aucun envoi n’a été effectué.",
      { error: true },
    );
    return;
  }
  if (!attempt) {
    showAcceptanceStatus(
      "Une acceptation précédente reste à confirmer. Réessayez la même cible avant d’en choisir une autre.",
      { error: true },
    );
    restoreAcceptanceControls();
    return;
  }
  // Exact retries share the tentative UUID; a later tentative owns a different lock.
  const requestOwner = attempt.acceptance_request_id;
  state.acceptanceRequestOwner = requestOwner;
  const ownsRequest = () => state.acceptanceRequestOwner === requestOwner;
  state.acceptingRecommendation = true;
  disableAcceptanceControls(true);
  triggerButton?.setAttribute("aria-busy", "true");
  showAcceptanceStatus("Enregistrement de votre choix et création de la mission…");

  try {
    const response = await fetch("/v1/decision-selections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(attempt),
    });
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      if (attemptOverride) {
        if (ownsRequest() && ownsRecoveryNavigation()) ui.retryPendingAcceptance.disabled = false;
        return;
      }
      clearPendingAcceptanceAttempt(attempt);
      if (!isCurrent() || !ownsRequest()) return;
      const [message, blocked] = acceptanceError(payload?.detail?.code, response.status);
      state.acceptanceBlocked = blocked;
      if (decision?.decision_id === expectedDecisionId) {
        show("decision");
        showAcceptanceStatus(message, { error: true });
      } else {
        await loadConfiguration();
        showAvailabilityError(message);
      }
      return;
    }
    const mission = payload.mission;
    const validAcceptedMission = payload.status === "accepted"
      && mission
      && payload.decision_id === expectedDecisionId
      && payload.catalog_key === selectedCatalogKey
      && payload.mission_id === mission.mission_id
      && payload.selection_id === mission.selection_id
      && payload.decision_id === mission.decision_id;
    if (!validAcceptedMission) {
      if (ownsRequest() && ownsRecoveryNavigation()) {
        if (recoveryNavigationOwner) ui.retryPendingAcceptance.disabled = false;
        else showUnresolvedAcceptance();
      }
      return;
    }
    if (!isCurrent() || !ownsRequest() || !ownsRecoveryNavigation()) {
      // The server owns this successful confirmation; keep it available as history.
      state.lastHistoricalAcceptance = payload;
      const cleared = clearPendingAcceptanceAttempt(attempt);
      if (cleared && ownsRequest()) showAcceptanceStatus("Mission enregistrée pour la décision précédente. Recalculez la nuit du site courant avant une observation immédiate.");
      return;
    }
    if (decision?.decision_id === expectedDecisionId) {
      const acceptedSubject = source === "primary_recommendation" ? decision
        : (decision.alternatives || []).find((item) => item.catalog_key === selectedCatalogKey);
      const acceptedButton = acceptanceControls().find((button) => (
        button.dataset.acceptanceSource === source && button.dataset.catalogKey === selectedCatalogKey
      ));
      const acceptedContainer = source === "primary_recommendation" ? ui.primaryIntentChoice
        : acceptedButton?.closest(".alternative-card")?.querySelector(".intent-choice");
      if (!acceptedSubject || (intentMode(acceptedSubject) !== "legacy" && !acceptedContainer)
          || !showAcceptedIntent(acceptedSubject, acceptedContainer, payload.selected_acquisition_intent_id)) {
        if (recoveryNavigationOwner) ui.retryPendingAcceptance.disabled = false;
        else showUnresolvedAcceptance();
        return;
      }
    }
    clearPendingAcceptanceAttempt(attempt);
    state.acceptedMission = {
      acceptedSiteGeneration: siteGeneration,
      savedAt: attempt.selected_at,
      acceptedSiteFingerprint: siteFingerprint,
      decision_id: payload.decision_id,
      selection_id: payload.selection_id,
      mission_id: payload.mission_id,
      selectedCatalogKey: payload.catalog_key,
      acquisitionIntentId: payload.selected_acquisition_intent_id,
      source,
      windowTimezone: windowTimezone(decision),
      mission,
    };
    state.savedMissions = [{...state.acceptedMission, source:"persisted"},
      ...state.savedMissions.filter(item => item.mission_id !== mission.mission_id)];
    renderSavedMissionChoices();
    if (decision?.project_comparison && selectedCatalogKey === decision.catalog_key) {
      renderProjectComparison(decision, document.querySelector('#decision'), state.acceptedMission);
    }
    if (decision?.decision_id === expectedDecisionId) {
      show("decision");
      showAcceptanceStatus(
        source === "alternative"
          ? `NightMerit recommandait ${decision.target || decision.catalog_key}. Vous avez choisi ${selectedTarget}.`
          : "Mission enregistrée.",
      );
    } else {
      showMessage(
        "Mission enregistrée",
        "La réponse du serveur confirme votre sélection et votre mission.",
        { kicker: "Sélection confirmée", retry: false },
      );
    }
    renderMission(mission);
    ui.mission.showModal();
  } catch (_error) {
    if (!recoveryNavigationOwner && isCurrent() && ownsRequest()) showUnresolvedAcceptance();
  } finally {
    if (ownsRequest()) {
      state.acceptanceRequestOwner = null;
      state.acceptingRecommendation = false;
      triggerButton?.removeAttribute("aria-busy");
      if ((isCurrent() || recoveryNavigationOwner) && ownsRecoveryNavigation() && hasUnresolvedAcceptance()) {
        if (recoveryNavigationOwner) ui.retryPendingAcceptance.disabled = false;
        else showUnresolvedAcceptance();
      } else if (isCurrent()) {
        restoreAcceptanceControls();
      }
    }
  }
}

function analysisFailureMessage(reason, afterRefusal) {
  return `${afterRefusal ? "La relance" : "L’analyse"} n’a pas abouti. Aucun nouveau résultat n’a été obtenu. ${afterRefusal ? "Le refus précédent n’a pas été réévalué. " : ""}Vos horaires et vos réglages sont conservés. ${reason}`;
}

async function loadTonight(availability) {
  if (guardUnresolvedAcceptance()) return;
  if (state.decisionSiteReloadRequired) {
    showAvailabilityError("La configuration a changé dans un autre onglet. Rechargez la configuration avant de préparer votre nuit.");
    setView("availability");
    return;
  }
  if (state.refusedSearchResume && !configurationDraftMatchesSaved()) {
    showFormError("Enregistrez vos réglages modifiés avant de relancer l’analyse.");
    setView("review");
    return;
  }
  if (!availability) {
    showAvailabilityError("Choisissez votre disponibilité avant de préparer la nuit.");
    setView("availability");
    return;
  }
  if (state.requestingRecommendation) return;
  document.querySelector('#decision .project-comparison')?.remove?.();
  document.querySelector('#message-state .project-comparison')?.remove?.();
  const configurationGeneration = state.configurationGeneration;
  const siteGeneration = state.decisionSiteGeneration;
  const siteFingerprint = decisionSiteFingerprint();
  const discovery = Boolean(state.discoveryMode);
  const compareProjects = Boolean(state.compareProjects);
  const selectedProjectId = discovery || compareProjects ? null : state.selectedProjectId;
  const confirmedFilters = discovery ? discoveryConfirmedFilters() : [];
  const candidateRecheck = state.missionRecheck;
  const recheck = candidateRecheck?.accepted && !discovery
    && candidateRecheck.projectId === selectedProjectId
    && candidateRecheck.siteFingerprint === siteFingerprint
    && availability.mode === "fixed_window"
    && Date.parse(availability.start) === Date.parse(candidateRecheck.start)
    && Date.parse(availability.end) === Date.parse(candidateRecheck.end)
    && availability.preparation_minutes === missionOperationalMinutes(candidateRecheck.accepted.mission).preparation
    && availability.flats_minutes === missionOperationalMinutes(candidateRecheck.accepted.mission).flats
      ? structuredClone(candidateRecheck) : null;
  const afterRefusal = Boolean(state.refusedSearchResume);
  state.requestingRecommendation = true;
  state.refusedSearchResume = null;
  state.availability = { ...availability };
  ui.recommendationSubmit.disabled = true;
  showAvailabilityError("");
  show("loading");
  const navigationOwner = {view: state.view, revision: state.viewRevision || 0};
  const isCurrent = () => configurationGeneration === state.configurationGeneration
    && compareProjects === Boolean(state.compareProjects)
    && selectedProjectId === (state.discoveryMode || state.compareProjects ? null : state.selectedProjectId)
    && discovery === Boolean(state.discoveryMode)
    && siteGeneration === state.decisionSiteGeneration
    && siteFingerprint === decisionSiteFingerprint() && !state.decisionSiteReloadRequired
    && navigationOwner.view === state.view
    && navigationOwner.revision === (state.viewRevision || 0);
  ui.refresh.disabled = true;
  setCurrentFieldObservationDecision(null);

  const waitMessage = document.querySelector("#analysis-wait");
  if (waitMessage) { waitMessage.hidden = true; waitMessage.textContent = ""; }
  const controller = new AbortController();
  let deadlineExceeded = false;
  const slowTimer = setTimeout(() => {
    if (!isCurrent() || !waitMessage) return;
    waitMessage.textContent = "L’analyse prend plus de temps que prévu. La récupération météo ou le calcul peuvent être en cause. Vos horaires sont conservés.";
    waitMessage.hidden = false;
  }, 10000);
  let deadlineTimer;
  const deadline = new Promise((_resolve, reject) => {
    deadlineTimer = setTimeout(() => {
      deadlineExceeded = true;
      reject(new Error("analysis_response_timeout"));
      controller.abort();
    }, 90000);
  });

  try {
    // The bound includes decoding the body. A late reply cannot reach rendering
    // even if a transport ignores abort; this does not claim to stop server work.
    const {response, payload} = await Promise.race([deadline, (async () => {
      const options = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: discovery ? JSON.stringify({availability, confirmed_filter_profile_ids: confirmedFilters}) : JSON.stringify({ availability, ...(compareProjects ? {compare_projects: true} : {}), ...(selectedProjectId ? {selected_project_id: selectedProjectId} : {}) }),
        signal: controller.signal,
      };
      const response = await (discovery
        ? fetch("/v1/target-suggestions", options)
        : fetch("/v1/tonight", options));
      const payload = await response.json().catch(() => ({}));
      return {response, payload};
    })()]);
    if (!isCurrent()) return;

    if (!response.ok) {
      saveMissionWeatherCheck(recheck, null);
      if (payload?.error === "user_profile_unavailable") {
        showConfigurationError("Votre configuration doit être rechargée avant de préparer la nuit.");
        return;
      }
      if (payload?.detail?.code === "location_timezone_unresolved") {
        state.availability = null;
        setConfigurationDraft(draftFromConfiguration(state.configuration));
        prefillConfiguration();
        showFormError("Le fuseau horaire du site ne peut pas être déterminé. Vérifiez les coordonnées du site avant de choisir une heure précise.");
        setView("site");
        return;
      }
      if (payload?.detail?.code === "invalid_tonight_equipment") {
        setConfigurationDraft(draftFromConfiguration(state.configuration));
        prefillConfiguration();
        showFormError("Vérifiez le matériel actif avant de préparer la nuit.");
        setView("equipment");
        return;
      }
      if (response.status === 422) {
        if (["selected_project_unavailable", "project_comparison_empty"].includes(payload?.detail?.code)) {
          showAvailabilityError(payload.detail.message);
          setView("availability");
          return;
        }
        showAvailabilityError(payload?.detail?.code?.startsWith("discovery_")
          ? "Vérifiez les filtres possédés et vos horaires avant de relancer la recherche."
          : backendAvailabilityMessage(payload?.detail));
        setView("availability");
        return;
      }
      const [title, body] = normalizeError(response, payload);
      const weatherFailure = response.status === 503
        && ["weather_unavailable", "weather_invalid", "weather_insufficient", "weather_stale"].includes(payload?.detail?.code);
      showAvailabilityError(weatherFailure
        ? analysisFailureMessage(`${title} ${body}`, afterRefusal) : `${title} ${body}`);
      setView("availability");
      return;
    }

    if (discovery) {
      renderTargetSuggestions(payload);
      return;
    }
    saveMissionWeatherCheck(recheck, payload);
    clearAcceptedMission();
    setCurrentFieldObservationDecision(payload);
    if (payload.status === "weather_refused") {
      showTonightUnavailable(payload);
      return;
    }

    if (payload.status !== "available" && !pendingIntentChoice(payload)) {
      showTonightUnavailable(payload);
      return;
    }

    renderDecision(payload);
  } catch (_error) {
    if (!isCurrent()) return;
    saveMissionWeatherCheck(recheck, null);
    showAvailabilityError(analysisFailureMessage(deadlineExceeded
      ? "L’analyse n’a pas répondu après 90 secondes. Réessayez dans un instant."
      : "Connexion impossible. Réessayez dans un instant.", afterRefusal));
    setView("availability");
  } finally {
    clearTimeout(slowTimer);
    clearTimeout(deadlineTimer);
    state.requestingRecommendation = false;
    updateDiscoveryAvailability();
    ui.refresh.disabled = false;
  }
}

document.querySelector("#site-next").addEventListener("click", () => {
  const [site, error] = readSite();
  if (error) {
    showFormError(error);
    const latitude = document.querySelector("#site-latitude");
    const longitude = document.querySelector("#site-longitude");
    if (!latitude.value.trim() || !longitude.value.trim()
        || error.includes("latitude") || error.includes("longitude")) {
      document.querySelector("#site-options").open = true;
      latitude.closest("details").open = true;
      (!latitude.value.trim() || error.includes("latitude") ? latitude : longitude).focus();
    }
    return;
  }
  state.configurationDraft.site = site;
  showFormError("");
  setView("equipment");
});

document.querySelector("#equipment-next").addEventListener("click", async () => {
  if (appliedUiMode === "simple" && simpleEquipmentPhase === "optics") {
    const custom=document.querySelector('input[name="equipment-kind"]:checked')?.value === "custom";
    if (!custom && !document.querySelector('input[name="preset-equipment"]:checked')) { showFormError("Choisissez votre objectif ou télescope."); return; }
    if (custom && !document.querySelector("#custom-optics-model").value.trim()) { showFormError("Indiquez le modèle de votre optique."); return; }
    showFormError(""); simpleEquipmentPhase="camera"; renderSimpleEquipment(); document.querySelector("#equipment-title").focus(); return;
  }
  const [equipment, error] = readEquipment();
  if (error) {
    showFormError(error);
    return;
  }
  state.configurationDraft.equipment = equipment;
  showFormError("");
  if (appliedUiMode === "simple" && typeof window.configureInitialFilters === "function") {
    const next = document.querySelector("#equipment-next");
    next.disabled = true;
    try {
      const proceed = () => window.configureInitialFilters();
      if (state.configuration?.configured && configurationDraftMatchesSaved()) await proceed();
      else await saveConfiguration({afterSave: proceed});
    } finally { next.disabled = false; }
    return;
  }
  if (renderProjects()) setView("projects");
});

document.querySelector("#projects-next").addEventListener("click", () => {
  if (!confirmDiscardProjectProgress()) return;
  showFormError("");
  if (appliedUiMode === "simple") {
    const unchanged = configurationDraftMatchesSaved();
    if (state.configuration?.configured && unchanged) setView("availability");
    else saveConfiguration();
    return;
  }
  renderReview();
  setView("review");
});

for (const button of document.querySelectorAll("[data-back]")) {
  button.addEventListener("click", () => {
    if (state.view === "equipment" && appliedUiMode === "simple" && simpleEquipmentPhase === "camera") { simpleEquipmentPhase="optics"; updateEquipmentSearch(); renderSimpleEquipment(); return; }
    if (state.view === "projects" && button.dataset.back !== "projects" && !confirmDiscardProjectProgress()) return;
    showFormError("");
    setView(button.dataset.back);
  });
}

for (const input of document.querySelectorAll('input[name="equipment-kind"]')) {
  input.addEventListener("change", () => { showFormError(""); toggleEquipmentKind(); });
}
document.querySelector("#equipment-reference-panel").addEventListener("toggle", event => {
  if (event.target.open) loadEquipmentReferences();
});
document.querySelector("#equipment-reference-retry").addEventListener("click", loadEquipmentReferences);
for (const selector of ["#equipment-reference-category", "#equipment-reference-query"]) {
  document.querySelector(selector).addEventListener(selector.endsWith("query") ? "input" : "change", renderEquipmentReferences);
}
document.querySelector("#equipment-find-component").addEventListener("click", () => {
  document.querySelector("#equipment-reference-query").value = document.querySelector("#equipment-search").value;
  document.querySelector("#equipment-reference-category").value = "all";
  document.querySelector("#equipment-reference-panel").open = true;
  loadEquipmentReferences();
  document.querySelector("#equipment-reference-query").focus();
});
document.querySelector("#equipment-search").addEventListener("input", () => { showFormError(""); updateEquipmentSearch(); });
document.querySelector("#equipment-clear-search").addEventListener("click", () => {
  showFormError("");
  document.querySelector("#equipment-search").value = "";
  updateEquipmentSearch();
  document.querySelector("#equipment-search").focus();
});
document.querySelector("#equipment-enter-custom").addEventListener("click", () => {
  showFormError("");
  document.querySelector('input[name="equipment-kind"][value="custom"]').checked = true;
  toggleEquipmentKind();
  document.querySelector("#custom-optics-manufacturer").focus();
});

function editConfiguration() {
  if (guardUnresolvedAcceptance()) return;
  if (state.view !== "review") {
    setConfigurationDraft(draftFromConfiguration(state.configuration));
    prefillConfiguration();
  }
  showFormError("");
  setView("site");
}

document.querySelector("#save-configuration").addEventListener("click", saveConfiguration);
document.querySelector("#project-templates-load").addEventListener("click", loadProjectTemplates);
document.querySelector("#project-template").addEventListener("change", renderNewProjectIntents);
document.querySelector("#project-add").addEventListener("click", addNewProject);
document.querySelector("#message-create-project").addEventListener("click", () => {
  if (guardUnresolvedAcceptance()) return;
  if (!renderProjects()) return;
  setView("projects");
  document.querySelector("#project-create").open = true;
  document.querySelector(document.querySelector("#project-create-fields").hidden
    ? "#project-templates-load" : "#project-template").focus();
});

document.querySelector("#configuration-projects").addEventListener("click", () => {
  if (guardUnresolvedAcceptance()) return;
  if (renderProjects()) setView("projects");
});

ui.configurationRetry.addEventListener("click", loadConfiguration);
ui.configurationRecover.addEventListener("click", showRecoveryConfirmation);
ui.configurationRecoveryCancel.addEventListener("click", hideRecoveryConfirmation);
ui.configurationRecoveryConfirm.addEventListener("click", recoverConfiguration);
ui.editConfiguration.addEventListener("click", editConfiguration);
document.querySelector("#availability-edit-configuration").addEventListener("click", editConfiguration);
ui.editAvailability.addEventListener("click", () => {
  if (guardUnresolvedAcceptance()) return;
  setView("availability");
});
ui.refresh.addEventListener("click", () => {
  if (guardUnresolvedAcceptance()) return;
  if (state.availability) loadTonight(state.availability);
  else setView("availability");
});
ui.retry.addEventListener("click", () => {
  if (guardUnresolvedAcceptance()) return;
  if (state.availability) loadTonight(state.availability);
  else setView("availability");
});
// Geometry is an explicit read-only aid, never a cached decision or mission.
let altitudeGuidanceRequest = null;
function altitudeGuidanceIsCurrent(owner) {
  return altitudeGuidanceRequest === owner && owner.project === state.selectedProjectId
    && !state.discoveryMode && owner.generation === state.configurationGeneration
    && owner.site === decisionSiteFingerprint() && owner.revision === state.viewRevision
    && document.querySelector("#altitude-guidance-dialog").open;
}
function renderAltitudeCurve(data) {
  const svg = document.querySelector("#altitude-guidance-chart");
  svg.querySelectorAll("g").forEach(node => node.remove());
  const ns = "http://www.w3.org/2000/svg", group = document.createElementNS(ns, "g");
  svg.append(group);
  const add = (tag, attributes, label) => {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    if (label !== undefined) node.textContent = label;
    group.append(node);return node;
  };
  const from = Date.parse(data.night_start), to = Date.parse(data.night_end);
  const x = time => 48 + (Date.parse(time) - from) / (to - from) * 560;
  const y = altitude => 190 - (altitude + 90) / 180 * 164;
  for (const angle of new Set([0, data.minimum_altitude_deg, 90])) {
    add("line", {x1:48, x2:608, y1:y(angle), y2:y(angle), stroke:"currentColor", opacity:.4,
      "stroke-dasharray": angle === data.minimum_altitude_deg ? "6 4" : "none"});
    add("text", {x:42, y:y(angle)+4, "text-anchor":"end", fill:"currentColor", "font-size":12}, `${angle}°`);
  }
  add("polyline", {points:data.points.map(point => `${x(point.time)},${y(point.altitude_deg)}`).join(" "),
    fill:"none", stroke:"var(--accent, #8bdccf)", "stroke-width":3});
  for (const [time, anchor] of [[data.night_start,"start"],[data.points[Math.floor(data.points.length/2)].time,"middle"],[data.night_end,"end"]]) {
    const label = new NightMeritTime.DateTimeFormat("fr-CH", {timeZone:data.timezone,hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(time));
    add("text", {x:x(time),y:218,"text-anchor":anchor,fill:"currentColor","font-size":13},label);
  }
  text("#altitude-curve-description", `${data.project_id}, seuil ${data.minimum_altitude_deg}°. ${siteDateTime(data.night_start,data.timezone)} à ${siteDateTime(data.night_end,data.timezone)}. Les horaires au-dessus du seuil sont listés sous la courbe.`);
}
async function openAltitudeGuidance({keepDate = false} = {}) {
  if (guardUnresolvedAcceptance() || !state.selectedProjectId || state.discoveryMode) return;
  const dialog = document.querySelector("#altitude-guidance-dialog");
  altitudeGuidanceRequest?.controller.abort();
  const owner = {project:state.selectedProjectId,generation:state.configurationGeneration,
    site:decisionSiteFingerprint(),revision:state.viewRevision,startedAt:performance.now(),controller:new AbortController()};
  altitudeGuidanceRequest = owner;
  const dateInput = document.querySelector("#altitude-guidance-date");
  if (!keepDate) {
    const mode = document.querySelector('input[name="availability-mode"]:checked')?.value;
    const start = mode === "fixed_window" || mode === "start_and_duration" ? document.querySelector("#availability-start").value : "";
    dateInput.value = start ? start.slice(0,10) : "";
    if (start && Number(start.slice(11,13)) < 12) {
      const day = new Date(`${start.slice(0,10)}T12:00:00Z`); day.setUTCDate(day.getUTCDate()-1);
      dateInput.value = day.toISOString().slice(0,10);
    }
  }
  text("#altitude-guidance-title", `Hauteur de ${owner.project} pendant la nuit`);
  text("#altitude-guidance-status", "Calcul de la hauteur, sans récupération météo…");
  document.querySelector("#altitude-guidance-result").hidden = true;
  document.querySelector("#altitude-guidance-intervals").replaceChildren();
  if (!dialog.open) dialog.showModal();
  const timer = setTimeout(() => owner.controller.abort(),10000);
  try {
    const query = dateInput.value ? `?night_date=${encodeURIComponent(dateInput.value)}` : "";
    const response = await fetch(`/v1/projects/${encodeURIComponent(owner.project)}/altitude-guidance${query}`,{cache:"no-store",signal:owner.controller.signal});
    const data = await response.json();
    if (!altitudeGuidanceIsCurrent(owner)) return;
    if (!response.ok) throw new Error(data?.detail?.code || "guidance_unavailable");
    const site = state.configuration?.site;
    if (data.project_id !== owner.project || data.latitude !== site?.latitude || data.longitude !== site?.longitude || data.timezone !== currentSiteTimezone()) throw new Error("guidance_site_changed");
    dateInput.value = data.night_date;
    if (data.status === "astronomical_night_unavailable") {
      text("#altitude-guidance-status", "La nuit astronomique ne peut pas être délimitée pour ce site et cette date. Aucun horaire n’est proposé.");return;
    }
    const nightLabel = new NightMeritTime.DateTimeFormat("fr-CH",{timeZone:"UTC",day:"numeric",month:"long",year:"numeric"}).format(new Date(`${data.night_date}T12:00:00Z`));
    text("#altitude-guidance-status", `Site : ${data.site_name} · horaires ${data.timezone} · nuit du ${nightLabel}`);
    text("#altitude-guidance-summary", `Seuil configuré : ${data.minimum_altitude_deg}°. Hauteur maximale sur la courbe : ${Math.max(...data.points.map(point=>point.altitude_deg)).toLocaleString("fr-CH",{maximumFractionDigits:1})}°. Ce calcul ne garantit pas un créneau productif.`);
    renderAltitudeCurve(data);
    const container = document.querySelector("#altitude-guidance-intervals");
    if (!data.intervals.length) {
      const p = document.createElement("p");p.textContent = "Aucun intervalle encore à venir au-dessus du seuil n’est trouvé pour cette nuit. Choisissez une autre date ou une autre cible.";container.append(p);
    }
    for (const interval of data.intervals) {
      const card=document.createElement("article"),p=document.createElement("p");
      p.textContent=`${siteDateTime(interval.start,data.timezone)} → ${siteDateTime(interval.end,data.timezone)} · ${interval.duration_minutes} min au-dessus du seuil.`;card.append(p);
      if (interval.can_analyze) {
        const button=document.createElement("button");button.type="button";button.className="primary-button";button.textContent="Analyser ce créneau";
        button.addEventListener("click",()=>{
          if (!altitudeGuidanceIsCurrent(owner) || guardUnresolvedAcceptance()) return;
          if (Date.parse(interval.start) <= Date.parse(data.computed_at) + performance.now() - owner.startedAt) { text("#altitude-guidance-status","Cet horaire de début est déjà passé. Choisissez à nouveau la date pour actualiser les horaires.");return; }
          const availability={mode:"fixed_window",start:interval.start,end:interval.end};
          document.querySelector('input[name="availability-mode"][value="fixed_window"]').checked=true;
          document.querySelector("#availability-start").value=formatDateTimeLocalInZone(new Date(interval.start),data.timezone);
          document.querySelector("#availability-end").value=formatDateTimeLocalInZone(new Date(interval.end),data.timezone);
          updateAvailabilityFields();dialog.close();loadTonight(availability);
        });card.append(button);
      } else {
        const note=document.createElement("p");note.className="field-note";note.textContent=`Trop court : une mission exige au moins ${data.required_continuous_minutes} minutes productives continues.`;card.append(note);
      }
      container.append(card);
    }
    document.querySelector("#altitude-guidance-result").hidden=false;
  } catch (error) {
    if (altitudeGuidanceIsCurrent(owner)) text("#altitude-guidance-status",error.message==="guidance_site_changed"
      ? "La configuration du site a changé. Fermez cette aide et rechargez votre configuration."
      : "Impossible de calculer ces horaires. Vérifiez la date (hier à dans 14 jours) et votre configuration, puis réessayez. Vos données sont conservées.");
  } finally {clearTimeout(timer);}
}
for (const id of ["availability-altitude-guidance","message-altitude-guidance"]) document.querySelector(`#${id}`).addEventListener("click",()=>openAltitudeGuidance());
document.querySelector("#altitude-guidance-close").addEventListener("click",()=>document.querySelector("#altitude-guidance-dialog").close());
document.querySelector("#altitude-guidance-dialog").addEventListener("close",()=>{altitudeGuidanceRequest?.controller.abort();altitudeGuidanceRequest=null;});
document.querySelector("#altitude-guidance-date").addEventListener("change",()=>openAltitudeGuidance({keepDate:true}));
document.querySelector("#altitude-guidance-refresh").addEventListener("click",()=>openAltitudeGuidance({keepDate:true}));

document.querySelector("#message-edit-availability").addEventListener("click", () => {
  if (guardUnresolvedAcceptance()) return;
  returnToRefusedSearch("availability");
});
ui.retryPendingAcceptance.addEventListener("click", retryPendingAcceptance);

for (const input of document.querySelectorAll('input[name="availability-mode"]')) {
  input.addEventListener("change", updateAvailabilityFields);
}
document.querySelector("#availability-start").addEventListener("input", updateAvailabilityOvernightHint);
document.querySelector("#availability-end").addEventListener("input", updateAvailabilityOvernightHint);

ui.availabilityForm.addEventListener("input", renderSearchResume);
ui.availabilityForm.addEventListener("change", renderSearchResume);

ui.availabilityForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (guardUnresolvedAcceptance()) return;
  if (state.requestingRecommendation) return;
  if (state.view === "review") {
    showAvailabilityError("Enregistrez votre configuration avant de préparer votre nuit.");
    return;
  }
  try {
    const availability = collectAvailabilityPayload();
    showAvailabilityError("");
    if (state.discoveryMode && !discoveryConfirmedFilters().length) {
      showAvailabilityError(document.querySelector("#discovery-filter-choices input")
        ? "Cochez un filtre que vous possédez avant de chercher une cible."
        : "La recherche automatique n’est pas encore disponible avec cet ensemble dans cette bêta. Revoir mon matériel permet de corriger votre sélection.");
      return;
    }
    loadTonight(availability);
  } catch (error) {
    const message = availabilityValidationMessages[error.availabilityCode]
      || "Vérifiez votre disponibilité avant de continuer.";
    showAvailabilityError(message);
    setView("availability");
  }
});

for (const selector of ["#site-name", "#site-latitude", "#site-longitude", "#site-bortle"]) {
  document.querySelector(selector).addEventListener("input", renderSiteSummary);
}

document.querySelector("#use-geolocation").addEventListener("click", () => {
  const message = document.querySelector("#geolocation-message");
  if (!navigator.geolocation) {
    message.textContent = "La localisation n’est pas disponible dans ce navigateur. Recherchez votre localité ci-dessus.";
    return;
  }
  message.textContent = "Recherche de votre position…";
  navigator.geolocation.getCurrentPosition(
    (position) => {
      document.querySelector("#site-latitude").value = position.coords.latitude.toFixed(6);
      document.querySelector("#site-longitude").value = position.coords.longitude.toFixed(6);
      renderSiteSummary();
      message.textContent = "Coordonnées ajoutées. Vous pouvez les corriger manuellement.";
    },
    (error) => {
      const reasons = {1: "L’accès à votre position a été refusé par le navigateur ou macOS.", 2: "Votre appareil ne parvient pas à déterminer votre position.", 3: "La recherche de position a pris trop de temps."};
      message.textContent = `${reasons[error.code] || "Position non disponible."} Recherchez votre localité ci-dessus ou saisissez les coordonnées manuellement.`;
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
  );
});

ui.openMission.addEventListener("click", () => acceptRecommendation({
  source: "primary_recommendation",
  selectedCatalogKey: state.currentDecision?.catalog_key,
  expectedDecisionId: state.currentDecision?.decision_id,
  triggerButton: ui.openMission,
  selectedTarget: state.currentDecision?.target,
}));
document.querySelector("#saved-mission-all").addEventListener("click", () => {
  if (guardUnresolvedAcceptance()) return;
  state.savedMissionProjectId = null;
  renderSavedMissionChoices();
  if (!ui.savedMissionChoice.disabled) ui.savedMissionChoice.focus();
});
document.querySelector("#saved-mission-prepare").addEventListener("click", () => {
  const projectId = state.savedMissionProjectId;
  if (projectId && Object.hasOwn(state.configuration?.projects || {}, projectId)) prepareGuidedSession({projectId});
});
document.querySelector("#saved-mission-retry").addEventListener("click", () => {
  if (guardUnresolvedAcceptance() || state.savedMissionLoading || state.requestingRecommendation || state.savingConfiguration) return;
  void restoreSavedMission({preserveActiveMission: true});
});
ui.savedMissionChoice.addEventListener("change", renderSavedMissionAvailability);
ui.openSavedMission.addEventListener("click", () => {
  const selected = savedMissionsForProject().find(item => item.mission_id === ui.savedMissionChoice.value);
  if (!selected || guardUnresolvedAcceptance()) return;
  state.acceptedMission = selected;
  renderMission(state.acceptedMission.mission);
  ui.mission.showModal();
});
document.querySelector("#session-choice").addEventListener("change", (event) => {
  guardianUI.status = null;
  guardianUI.message = "";
  state.activeSessionId = event.target.value || null;
  void refreshGuardianRenewal();
  state.fieldObservationSelectedExecutionId = event.target.value || null;
  renderSession();
  syncFieldObservationContext();
});
document.querySelector("#guardian-confirm").addEventListener("click", confirmGuardianRenewal);
document.querySelector("#guardian-refresh").addEventListener("click", refreshGuardianRenewal);
// Presentation only. Never calls fetch, renew, start or stop.
const guardianVisualTimer = setInterval(renderGuardianRenewal, 1000);
// Node-based browser harnesses should not be kept alive by a visual timer.
guardianVisualTimer?.unref?.();
document.querySelector("#session-start").addEventListener("click", requestManualStart);
document.querySelector("#manual-start-cancel").addEventListener("click", closeManualStart);
document.querySelector("#manual-start-dialog").addEventListener("cancel", event => {
  event.preventDefault(); closeManualStart();
});
document.querySelector("#manual-start-dialog").addEventListener("close", () => { manualStartUI.pending = null; });
document.querySelector("#manual-start-recheck").addEventListener("click", () => {
  const attempt = manualStartUI.pending;
  closeManualStart();
  if (!attempt || manualStartContext() !== attempt.context) {
    sessionMessage("Le plan a changé. Rouvrez-le avant de vérifier la météo.", {error: true}); return;
  }
  void checkMissionConditions();
});
document.querySelector("#manual-start-confirm").addEventListener("click", () => {
  const attempt = manualStartUI.pending;
  if (!attempt || state.sessionBusy || guardianUI.pending) return;
  closeManualStart();
  void runManualStart(attempt);
});
document.querySelector("#session-complete").addEventListener("click", () => sessionCommand((missionId) => closeSession(missionId, "completed"), {transition: true}));
document.querySelector("#session-interrupt").addEventListener("click", () => sessionCommand((missionId) => closeSession(missionId, "interrupted"), {transition: true}));
for (const id of ["session-duration-method", "session-retained-frames", "session-frame-seconds", "session-hours", "session-minutes", "session-seconds"]) {
  document.getElementById(id).addEventListener("input", updateSessionDurationPreview);
}
document.querySelector("#session-no-images").addEventListener("click", () => sessionCommand(recordSessionNoImages));
document.querySelector("#session-record-evidence").addEventListener("click", () => sessionCommand(recordSessionEvidence));
document.querySelector("#session-apply-credit").addEventListener("click", () => sessionCommand(creditSession));
document.querySelector("#observation-choose-decision").addEventListener("click", openRecentDecisions);
document.querySelector("#observation-observed-at").addEventListener("input", observedAtChanged);
document.querySelector("#observation-retry-decisions").addEventListener("click", () => loadRecentDecisions());
document.querySelector("#observation-more-decisions").addEventListener("click", () => loadRecentDecisions(true));
document.querySelector("#observation-extend-decisions").addEventListener("click", () => {
  state.recentDecisions.extension += 1;
  loadRecentDecisions();
});
document.querySelector("#observation-keep-decision").addEventListener("click", confirmFieldObservationDecision);
document.querySelector("#observation-return-current-decision").addEventListener("click", returnToCurrentFieldObservationDecision);
document.querySelector("#field-observation-form").addEventListener("submit", submitFieldObservation);
document.querySelector("#observation-reconcile").addEventListener("click", reconcileFieldObservationLock);
document.querySelector("#observation-refresh-context").addEventListener("click", refreshInvalidFieldObservationContext);
document.querySelector("#observation-abandon-pending").addEventListener("click", abandonFieldObservationLock);
window.addEventListener("storage", handleFieldObservationStorageEvent);
window.addEventListener("storage", handleDecisionSiteStorageEvent);
document.querySelector("#open-observation-catalogue").addEventListener("click", () => openFieldObservation("catalogue"));
window.addEventListener("pageshow", handleFieldObservationPageShow);
ui.addObservationMessage.addEventListener("click", () => openFieldObservation("decision"));
ui.addObservationDecision.addEventListener("click", () => openFieldObservation("decision"));
ui.addObservationMission.addEventListener("click", openSessionFieldObservation);
  ui.closeObservation.addEventListener("click", () => {
    invalidateFieldObservationOperation();
    ui.observation.close();
  });
ui.observation.addEventListener("click", (event) => {
    if (event.target === ui.observation) {
      invalidateFieldObservationOperation();
      ui.observation.close();
    }
  });
ui.closeMission.addEventListener("click", () => ui.mission.close());
ui.missionBack.addEventListener("click", () => ui.mission.close());
document.querySelector("#mission-check-conditions").addEventListener("click", checkMissionConditions);
ui.mission.addEventListener("click", (event) => {
  if (event.target === ui.mission) ui.mission.close();
});
ui.observation.addEventListener("close", () => {
  state.outcomeLineageGeneration = (state.outcomeLineageGeneration || 0) + 1;
  state.outcomeLineageStatus = "pending";
  invalidateFieldObservationOperation();
  state.outcomeToken = (state.outcomeToken || 0) + 1;
});
document.querySelector("#outcome-reopen").addEventListener("click", openSavedObservationLibrary);
document.querySelector("#saved-observations-open").addEventListener("click", openSavedObservationLibrary);
document.querySelector("#saved-observations-close").addEventListener("click", () => document.querySelector("#saved-observations-dialog").close());
document.querySelector("#saved-observation-back").addEventListener("click", () => {
  ui.observation.close();
  openSavedObservationLibrary();
});
document.querySelector("#saved-observations-dialog").addEventListener("close", () => {
  if (state.savedObservationLibrary) state.savedObservationLibrary.generation++;
});
document.querySelector("#saved-observations-more").addEventListener("click", () => loadSavedObservationLibrary(true));
document.querySelector("#saved-observations-retry").addEventListener("click", () => loadSavedObservationLibrary(false));
document.querySelector("#outcome-compare").addEventListener("click", () => consultOutcomeEvaluation(true));
document.querySelector("#outcome-read").addEventListener("click", () => consultOutcomeEvaluation(false));
document.querySelector("#outcome-observation").addEventListener("change", event => {
  state.outcomeObservationId = event.target.value || null;
  state.outcomeManualObservationId = state.outcomeObservationId;
  state.outcomeToken = (state.outcomeToken || 0) + 1;
  renderSavedFieldObservations();
  clearOutcomePresentation();
  document.querySelector("#outcome-result").textContent = "Observation enregistrée sélectionnée. Consultez ou comparez explicitement.";
});
uiPresentationListener = updateGuidedPresentation;
document.querySelector("#nav-projects").addEventListener("click", navigateGuidedProjects);
document.querySelector("#nav-tonight").addEventListener("click", prepareGuidedSession);
updateGuidedPresentation();

// Outcome History: independent read-only view and request generation.
function invalidateOutcomeHistory() {
  historyState.generation += 1;
  historyState.cursor = null;
}
function updateHistoryFilterSummary() {
  const form = document.querySelector("#history-filters");
  const summary = document.querySelector("#history-filter-summary");
  if (!form || !summary) return;
  const value = name => form.elements.namedItem(name).value;
  const active = [];
  const latitude = value("latitude"), longitude = value("longitude");
  if (latitude || longitude) {
    const site = state.configuration?.site;
    const current = latitude !== "" && longitude !== "" && Number.isFinite(site?.latitude)
      && Number.isFinite(site?.longitude) && Number(latitude) === site.latitude && Number(longitude) === site.longitude;
    active.push(current ? "ce site" : "site personnalisé");
  }
  if (value("provider")) active.push(value("provider") === "open-meteo" ? "Open-Meteo" : `source : ${value("provider")}`);
  const labels = {
    variable: {temperature_c: "température", relative_humidity_percent: "humidité", wind_speed_kmh: "vent", cloud_cover_percent: "nuages"},
    mode: {decision_only: "décision seule", execution: "exécution"},
    status: {comparable: "couverture comparable", partial: "couverture partielle", not_comparable: "couverture non comparable"},
  };
  for (const name of ["variable", "mode", "status"]) {
    if (value(name)) active.push(labels[name][value(name)] || `${name} : ${value(name)}`);
  }
  // The default false also restricts the population: make that scope explicit.
  active.push(form.elements.namedItem("include_superseded").checked
    ? "observations remplacées incluses" : "observations actuelles");
  const text = document.documentElement?.dataset.uiMode === "pro" ? "Filtres avancés"
    : `Filtres actifs : ${active.join(" · ")} — Modifier`;
  if (summary.textContent !== text) summary.textContent = text;
}
function historyParameters() {
  updateHistoryFilterSummary();
  const parameters = new URLSearchParams();
  const form = document.querySelector("#history-filters");
  for (const name of ["observed_from", "observed_to", "latitude", "longitude", "provider", "variable", "mode", "status"]) {
    const value = form.elements.namedItem(name).value;
    if (value) parameters.set(name, name.startsWith("observed_") ? `${value}Z` : value);
  }
  parameters.set("include_superseded", String(form.elements.namedItem("include_superseded").checked));
  return parameters;
}
function historyText(parent, tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  parent.appendChild(node);
  return node;
}
function renderOutcomeHistory(data) {
  updateHistoryFilterSummary();
  const summary = document.querySelector("#history-statistics");
  summary.replaceChildren();
  const stats = data.statistics;
  if (stats) {
    historyText(summary, "p", `N évaluations = ${stats.n_evaluations} · N observations = ${stats.n_observations} · N décisions = ${stats.n_decisions} · N exécutions = ${stats.n_executions}`);
    historyText(summary, "p", `Couverture : comparable ${stats.coverage.comparable}, partielle ${stats.coverage.partial}, non comparable ${stats.coverage.not_comparable} (N = ${stats.n_evaluations}).`);
    for (const [name, value] of Object.entries(stats.variables)) {
      const unit = value.error_unit === "percentage_points" ? "points de pourcentage" : value.error_unit;
      const means = name === "cloud_cover_percent" ? "" : ` · erreur signée moyenne ${value.mean_signed_error ?? "absente"} ${unit} · erreur absolue moyenne ${value.mean_absolute_error ?? "absente"} ${unit}`;
      historyText(summary, "p", `${name} : N comparable = ${value.n_comparable}, non comparable = ${value.n_not_comparable}, absent = ${value.n_absent}${means} · N décisions = ${value.n_decisions}, N exécutions = ${value.n_executions}`);
    }
    historyText(summary, "p", `Nuages : N = ${stats.clouds.n} · match ${stats.clouds.match} · mismatch ${stats.clouds.mismatch}`);
    const matrix = historyText(summary, "table", "");
    matrix.className = "history-matrix";
    historyText(matrix, "caption", "Nuages : prévu × observé (effectifs)");
    const categories = ["clear", "few", "partly_cloudy", "mostly_cloudy", "overcast"];
    const header = historyText(matrix, "tr", "");
    historyText(header, "th", "Prévu / observé");
    for (const category of categories) historyText(header, "th", category);
    for (const forecast of categories) {
      const row = historyText(matrix, "tr", "");
      historyText(row, "th", forecast);
      for (const observed of categories) historyText(row, "td", String(stats.clouds.forecast_x_observed[forecast]?.[observed] ?? 0));
    }
    for (const [code, n] of Object.entries(stats.reason_observation_counts)) historyText(summary, "p", `${code} : N observations distinctes = ${n}`);
  } else {
    historyText(summary, "p", "Statistiques suspendues : la population active ne peut pas être certifiée.");
  }
  const container = document.querySelector("#history-table");
  container.replaceChildren();
  if (!data.rows.length) {
    const empty = historyText(container, "p", "Aucune validation lisible pour ces filtres.");
    if (empty.dataset) {
      empty.dataset.proText = empty.textContent;
      empty.dataset.simpleText = "Aucune comparaison disponible pour ces filtres.";
    }
    if (document.documentElement?.dataset.uiMode !== "pro") empty.textContent = "Aucune comparaison disponible pour ces filtres.";
  }
  const table = historyText(container, "table", "");
  const head = historyText(table, "tr", "");
  for (const label of ["Date observée UTC", "Site exact", "Contexte", "Mode", "Couverture", "Prévu / Observé / Écart", "Détail"]) {
    const cell = historyText(head, "th", label);
    if (["Site exact", "Mode", "Couverture"].includes(label)) cell.setAttribute?.("data-pro-only", "");
  }
  for (const item of data.rows) {
    const row = historyText(table, "tr", "");
    historyText(row, "td", item.observed_at_utc ?? "Inconnue");
    historyText(row, "td", item.site ? `${item.site.latitude}, ${item.site.longitude}` : "Inconnu").setAttribute?.("data-pro-only", "");
    const contextCell = historyText(row, "td", [item.context.site_name, item.context.target].filter(Boolean).join(" · ") || "Inconnu");
    historyText(contextCell, "span", [item.context.imaging_field_id, item.context.acquisition_intent_id].filter(Boolean).join(" · ")).setAttribute?.("data-pro-only", "");
    historyText(row, "td", item.mode === "execution" ? "Exécution" : "Décision seule").setAttribute?.("data-pro-only", "");
    historyText(row, "td", `${item.status} · ${item.supersession}`).setAttribute?.("data-pro-only", "");
    const valueCell = historyText(row, "td", item.results.map(v => v.status === "comparable" ?
      `${v.variable} : prévu ${v.forecast_value ?? v.predicted_condition}, observé ${v.observed_value ?? v.observed_condition} ${v.unit}${v.signed_error == null ? ` · ${v.outcome}` : ` · écart signé ${v.signed_error}, absolu ${v.absolute_error} ${v.variable === "relative_humidity_percent" ? "points de pourcentage" : v.unit}`}` : `${v.variable} : non comparable`).join(" ; "));
    if (valueCell.dataset) {
      const wording = {temperature_c: "Température", relative_humidity_percent: "Humidité",
        wind_speed_kmh: "Vent", cloud_cover_percent: "Nuages", clear: "Dégagé", few: "Quelques nuages",
        partly_cloudy: "Partiellement couvert", mostly_cloudy: "Très nuageux", overcast: "Couvert",
        match: "conditions identiques", mismatch: "conditions différentes", unknown: "Inconnu"};
      valueCell.dataset.proText = valueCell.textContent;
      valueCell.dataset.simpleText = valueCell.textContent.replace(
        /temperature_c|relative_humidity_percent|wind_speed_kmh|cloud_cover_percent|partly_cloudy|mostly_cloudy|overcast|clear|few|mismatch|match|unknown/g,
        token => wording[token]);
      if (document.documentElement?.dataset.uiMode !== "pro") valueCell.textContent = valueCell.dataset.simpleText;
    }
    const cell = historyText(row, "td", "");
    const detail = historyText(cell, "details", "");
    historyText(detail, "summary", "Détails techniques");
    detail.setAttribute?.("data-mode-disclosure", "");
    detail.open = document.documentElement?.dataset.uiMode === "pro";
    historyText(detail, "p", `Providers comparés : ${item.compared_providers.join(", ") || "inconnus"} · Providers de l’evidence : ${item.evidence_providers.join(", ") || "inconnus"}`);
    if (item.assessment) historyText(detail, "p", `Suffisance des éléments d’évaluation : ${item.assessment.status}`);
    historyText(detail, "pre", JSON.stringify({observation_id: item.observation_id, evaluation_id: item.evaluation_id, decision_id: item.decision_id, execution_id: item.execution_id,
      provenance: item.observation_provenance, results: item.results, context: item.context, unknown_dimensions: item.unknown_dimensions,
      reasons: item.reasons, exclusions: item.exclusion_reasons, version: item.evaluation_algorithm_version,
      comparison_version: item.algorithm_version, scope: item.forecast_scope, policies: item.parameters}, null, 2));
  }
  historyState.cursor = data.next_cursor;
  document.querySelector("#history-next").hidden = !data.next_cursor;
  const degraded = data.completeness !== "complete" || data.certification !== "certified";
  const message = document.querySelector("#history-message");
  message.classList.toggle("history-degraded", degraded);
  message.textContent = degraded ? `Lecture incomplète ou non certifiée. ${data.readable_filtered_rows} lignes lisibles ; statistiques suspendues. Diagnostics : ${data.diagnostics.map(d => d.code).join(", ")}` :
    `${data.readable_filtered_rows} lignes lisibles. ${data.diagnostics.length ? `Diagnostics : ${data.diagnostics.map(d => d.code).join(", ")}` : ""}`;
}
async function loadOutcomeHistory(next = false) {
  const cursor = next ? historyState.cursor : null;
  invalidateOutcomeHistory();
  const generation = historyState.generation;
  const parameters = historyParameters();
  if (cursor) parameters.set("cursor", cursor);
  document.querySelector("#history-message").textContent = "Lecture de l’historique…";
  document.querySelector("#history-next").hidden = true;
  document.querySelector("#history-statistics").replaceChildren();
  document.querySelector("#history-table").replaceChildren();
  try {
    const response = await fetch(`/v1/outcome-evaluations/history?${parameters}`, {method: "GET"});
    const data = await response.json();
    if (generation !== historyState.generation || !historyState.open) return;
    if (!response.ok) {
      document.querySelector("#history-message").textContent = response.status === 409 ? "Les données ont changé. Rechargez l’historique pour reprendre la pagination." :
        response.status === 422 ? "Filtres ou curseur invalides. Vérifiez la période UTC et les coordonnées exactes." : "Historique indisponible. Rechargez pour réessayer.";
      return;
    }
    renderOutcomeHistory(data);
  } catch (error) {
    if (generation === historyState.generation && historyState.open) document.querySelector("#history-message").textContent = "Lecture impossible. Rechargez pour réessayer.";
  }
}
document.querySelector("#history-open").addEventListener("click", () => {
  historyState.open = true;
  document.querySelector("#history-dialog").showModal();
  loadOutcomeHistory();
});
document.querySelector("#history-close").addEventListener("click", () => document.querySelector("#history-dialog").close());
document.querySelector("#history-dialog").addEventListener("close", () => {historyState.open = false; invalidateOutcomeHistory();});
document.querySelector("#history-dialog").addEventListener("cancel", () => {historyState.open = false; invalidateOutcomeHistory();});
document.querySelector("#history-filters").addEventListener("submit", event => {event.preventDefault(); loadOutcomeHistory();});
document.querySelector("#history-filters").addEventListener("input", () => {updateHistoryFilterSummary(); invalidateOutcomeHistory(); document.querySelector("#history-next").hidden = true; document.querySelector("#history-statistics").replaceChildren(); document.querySelector("#history-table").replaceChildren(); document.querySelector("#history-message").textContent = "Filtres modifiés. Rechargez l’historique.";});
document.querySelector("#history-filters").addEventListener("change", () => loadOutcomeHistory());
document.querySelector("#history-next").addEventListener("click", () => loadOutcomeHistory(true));

document.querySelector("#history-current-site").addEventListener("click", () => {
  const site = state.configuration?.site;
  if (!Number.isFinite(site?.latitude) || !Number.isFinite(site?.longitude)
      || Math.abs(site.latitude) > 90 || Math.abs(site.longitude) > 180) {
    document.querySelector("#history-message").textContent = "Coordonnées du site indisponibles.";
    return;
  }
  document.querySelector('#history-filters [name="latitude"]').value = site.latitude;
  document.querySelector('#history-filters [name="longitude"]').value = site.longitude;
  updateHistoryFilterSummary();
  invalidateOutcomeHistory();
  document.querySelector("#history-next").hidden = true;
  document.querySelector("#history-statistics").replaceChildren();
  document.querySelector("#history-table").replaceChildren();
  document.querySelector("#history-message").textContent = "Site sélectionné. Rechargez l’historique.";
});


function updateDiscoveryAvailability() {
  const unavailable = state.discoveryMode && !document.querySelector("#discovery-filter-choices input");
  ui.recommendationSubmit.disabled = state.view === "review" || state.requestingRecommendation || unavailable;
  document.querySelector("#discovery-review-equipment").hidden = !unavailable;
}

document.querySelector("#discovery-review-equipment").addEventListener("click", () => {
  if (guardUnresolvedAcceptance()) return;
  setView("equipment");
});

function discoveryConfirmedFilters() {
  return [...document.querySelectorAll("#discovery-filter-choices input:checked")].map(input => input.value);
}

async function setProjectComparisonMode() {
  if (state.requestingRecommendation || state.savingConfiguration || guardUnresolvedAcceptance()) return;
  const transition = setDiscoveryMode(false);
  const generation = state.discoveryGeneration;
  await transition;
  if (generation !== state.discoveryGeneration || state.requestingRecommendation || state.savingConfiguration || guardUnresolvedAcceptance()) return;
  state.selectedProjectId = null;
  state.compareProjects = true;
  document.querySelector('#compare-projects').checked = true;
  document.querySelector('#availability-selected-project').hidden = true;
  document.querySelector('#availability-altitude-guidance').hidden = true;
  updateGuidedPresentation();
}
document.querySelector('#compare-projects').addEventListener('change', event => {
  if (state.requestingRecommendation || state.savingConfiguration || guardUnresolvedAcceptance()) {
    event.target.checked = Boolean(state.compareProjects); return;
  }
  if (event.target.checked) void setProjectComparisonMode();
  else void setDiscoveryMode(false);
});

async function setDiscoveryMode(enabled) {
  state.missionRecheck = null;
  state.compareProjects = false;
  document.querySelector('#compare-projects').checked = false;
  const generation = (state.discoveryGeneration || 0) + 1;
  state.discoveryGeneration = generation;
  state.discoveryMode = enabled;
  if (enabled) state.selectedProjectId = null;
  document.querySelector("#availability-altitude-guidance").hidden = enabled || !state.selectedProjectId;
  if (document.querySelector("#altitude-guidance-dialog").open) document.querySelector("#altitude-guidance-dialog").close();
  const chosenNotice = document.querySelector("#availability-selected-project");
  if (enabled && chosenNotice) chosenNotice.hidden = true;
  document.querySelector("#discover-targets").checked = enabled;
  document.querySelector("#discovery-filters").hidden = !enabled;
  ui.recommendationSubmit.textContent = enabled ? "Chercher une cible pour mes horaires" : "Préparer ma nuit";
  updateGuidedPresentation();
  updateDiscoveryAvailability();
  if (!enabled) return;
  const feedback = document.querySelector("#discovery-filter-feedback");
  feedback.textContent = "Chargement des filtres pris en charge…";
  const equipment = state.configurationDraft.equipment?.preset_id;
  const previouslyConfirmed = equipment === state.discoveryEquipment ? new Set(discoveryConfirmedFilters()) : new Set();
  document.querySelector("#discovery-filter-choices").replaceChildren();
  updateDiscoveryAvailability();
  if (typeof loadFilterInventoryForDiscovery === "function") await loadFilterInventoryForDiscovery(equipment);
  await loadProjectTemplates();
  if (!state.discoveryMode || generation !== state.discoveryGeneration || equipment !== state.configurationDraft.equipment?.preset_id) return;
  const choices = document.querySelector("#discovery-filter-choices");
  choices.replaceChildren();
  state.discoveryEquipment = equipment;
  const filters = new Map();
  for (const template of (state.projectTemplates || []).filter(item => item.discovery_supported)) {
    for (const intent of template.acquisition_intents) {
      for (const filter of intent.supported_filters.filter(item => item.equipment_id === equipment)) filters.set(filter.filter_profile_id, filter);
    }
  }
  for (const filter of filters.values()) {
    const label = document.createElement("label"); label.className = "check-field";
    const input = document.createElement("input"); input.type = "checkbox"; input.value = filter.filter_profile_id;
    const installed = window.nightMeritInstalledFilters;
    if (installed && installed.equipment === equipment && installed.ids !== null && !installed.ids.includes(input.value)) continue;
    input.checked = previouslyConfirmed.has(input.value) || Boolean(installed && installed.equipment === equipment && installed.ids?.includes(input.value));
    const text = document.createElement("span"); text.textContent = `${filter.label} (${filter.fwhm_nm} nm)`;
    label.append(input, text); choices.append(label);
  }
  feedback.textContent = filters.size ? "La recherche retient jusqu’à trois choix parmi les nébuleuses prises en charge en Hα et la Rosette en OIII/SII, si les conditions le permettent."
    : "La recherche automatique n’est pas encore disponible avec cet ensemble dans cette bêta. Vos réglages sont conservés.";
  if (window.nightMeritInstalledFilters?.equipment === equipment && window.nightMeritInstalledFilters.ids !== null && !choices.querySelector('input')) feedback.textContent = window.nightMeritInstalledFilters.noFilter ? "Vous avez choisi de continuer sans filtre. Cette recherche nécessite un filtre compatible. Pour en ajouter un, ouvrez « Déclarer ou modifier mes filtres »." : "Aucun de vos filtres déclarés n’est compatible avec cette recherche. Une référence non prise en charge reste mémorisée, mais ne peut pas servir aux calculs. Vérifiez les références dans « Déclarer ou modifier mes filtres ».";
  updateDiscoveryAvailability();
}

document.querySelector("#discover-targets").addEventListener("change", event => setDiscoveryMode(event.target.checked));
document.querySelector("#discover-from-projects").addEventListener("click", async () => {
  if (guardUnresolvedAcceptance() || !confirmDiscardProjectProgress()) return;
  const revision = state.viewRevision;
  const configurationGeneration = state.configurationGeneration;
  await setDiscoveryMode(true);
  if (revision !== state.viewRevision || configurationGeneration !== state.configurationGeneration || !state.discoveryMode) return;
  if (state.configuration?.configured && configurationDraftMatchesSaved()) setView("availability");
  else await saveConfiguration();
});
document.querySelector("#message-discover-targets").addEventListener("click", () => {
  if (guardUnresolvedAcceptance() || !confirmDiscardProjectProgress()) return;
  if (!state.configuration?.configured || !configurationDraftMatchesSaved()) {
    showFormError("Enregistrez vos réglages avant de chercher une autre cible.");
    setView("projects");
    return;
  }
  setView("availability");
  setDiscoveryMode(true);
});
document.querySelector("#discovery-back").addEventListener("click", () => { if (!guardUnresolvedAcceptance()) setView("availability"); });
document.querySelector("#discovery-refresh").addEventListener("click", () => {
  if (guardUnresolvedAcceptance() || state.requestingRecommendation) return;
  if (!state.discoveryMode || !state.availability) {
    setView("availability");
    return;
  }
  loadTonight(state.availability);
});

function renderTargetSuggestions(payload) {
  setView("discovery");
  const hasSuggestions = Boolean(payload.suggestions?.length);
  document.querySelector("#target-suggestions-title").textContent = hasSuggestions
    ? "Que pourriez-vous photographier ?" : "Aucune cible proposée pour vos horaires";
  document.querySelector("#discovery-refresh").hidden = hasSuggestions;
  const cards = document.querySelector("#target-suggestion-cards"); cards.replaceChildren();
  const status = document.querySelector("#target-suggestions-status");
  status.dataset.proText = hasSuggestions
    ? payload.notice : "La recherche n’a retenu aucune cible parmi celles prises en charge avec vos horaires, votre matériel, vos filtres confirmés et les conditions prévues. Vos réglages et vos projets sont conservés. Vous pouvez réessayer lorsque les prévisions évoluent, sans refaire la configuration.";
  status.dataset.simpleText = !hasSuggestions && payload.refusal_reason === "clouds_no_productive_window"
    ? "Les prévisions annoncent trop de nuages pour photographier les cibles évaluées. Aucun créneau exploitable n’a été trouvé pour vos horaires. Réessayez lorsque les prévisions évoluent. Vos réglages et vos projets sont conservés. Aucune photo ni séance n’a été ajoutée."
    : !hasSuggestions && payload.refusal_reason === "clouds_humidity_no_productive_window"
      ? "Les nuages prévus et la forte humidité ne permettent pas de trouver un créneau exploitable pour les cibles évaluées avec vos horaires. Réessayez lorsque les prévisions évoluent. Vos réglages et vos projets sont conservés. Aucune photo ni séance n’a été ajoutée."
      : status.dataset.proText;
  if (globalThis.NightMeritPresentation?.demoEnabled) {
    status.dataset.proText = status.dataset.simpleText = globalThis.NightMeritPresentation.discoveryCopy(hasSuggestions);
  }
  status.textContent = status.dataset[appliedUiMode === "pro" ? "proText" : "simpleText"];
  document.querySelector("#target-suggestions-scope").textContent = payload.scope || "";
  renderEquipmentCatalogue(payload.catalogue);
  let refusalEvidence = document.querySelector("#discovery-refusal-evidence");
  if (!refusalEvidence) {refusalEvidence = document.createElement("div");refusalEvidence.id="discovery-refusal-evidence";refusalEvidence.className="refusal-summary";document.querySelector("#target-suggestions-status").after(refusalEvidence);}
  refusalEvidence.replaceChildren(); refusalEvidence.hidden = hasSuggestions;
  if (!hasSuggestions) renderRefusalEvidence(refusalEvidence,payload,refusalSiteTimezone(payload));
  for (const suggestion of payload.suggestions || []) {
    const card = document.createElement("article"); card.className = "target-suggestion-card";
    const title = document.createElement("h3"); title.textContent = `${suggestion.display_name} · ${suggestion.filter_type === "Ha" ? "Hα" : suggestion.filter_type}`;
    const figure = document.createElement("figure");
    const image = document.createElement("img"); image.src = suggestion.image.src; image.alt = suggestion.image.alt || `Image de référence de ${suggestion.display_name}`;
    image.width = 160; image.height = 140;
    image.addEventListener("error", () => { image.hidden = true; });
    const caption = document.createElement("figcaption");
    const source = document.createElement("a"); source.href = suggestion.image.source_url; source.textContent = suggestion.image.credit;
    source.target = "_blank"; source.rel = "noopener noreferrer";
    const license = document.createElement("a"); license.href = suggestion.image.license_url; license.textContent = suggestion.image.license_label || "CC BY 4.0"; license.target = "_blank"; license.rel = "noopener noreferrer";
    caption.append(source, document.createTextNode(" · "), license);
    figure.append(image, caption);
    const reference = document.createElement("p"); reference.className = "field-note";
    reference.textContent = suggestion.image.note || "Image de référence en couleur. Avec un seul filtre Hα, OIII ou SII, votre image sera monochrome ; son cadrage et ses détails dépendront de votre matériel et de vos poses.";
    const timing = document.createElement("p"); timing.textContent = `Créneau estimé : ${missionDateTimeLabel(suggestion.window_start, currentSiteTimezone())} → ${missionDateTimeLabel(suggestion.window_end, currentSiteTimezone())}.`;
    const filter = document.createElement("p"); filter.textContent = `Filtre confirmé : ${suggestion.filter.label} (${suggestion.filter.fwhm_nm} nm).`;
    const why = document.createElement("p"); why.textContent = suggestion.guidance.purpose;
    const difficulty = document.createElement("p"); difficulty.textContent = suggestion.guidance.difficulty;
    const advice = document.createElement("p"); advice.textContent = suggestion.guidance.advice;
    const choose = document.createElement("button"); choose.type = "button"; choose.className = "primary-button";
    choose.textContent = suggestion.already_saved ? "Retrouver ce projet" : "Choisir cette cible";
    choose.addEventListener("click", async () => {
      if (guardUnresolvedAcceptance() || !confirmDiscardProjectProgress()) return;
      await setDiscoveryMode(false);
      state.selectedProjectId = suggestion.existing_project_key || suggestion.catalog_key;
      setView("projects");
      const existingKey = suggestion.existing_project_key || suggestion.catalog_key;
      if (Object.hasOwn(state.configuration?.projects || {}, existingKey)) { await openProjectProgress(existingKey, { discoveryIntentId: suggestion.acquisition_intent_id }); return; }
      if (!state.projectTemplates?.length) await loadProjectTemplates();
      document.querySelector("#project-create").open = true;
      document.querySelector("#project-template").value = suggestion.catalog_key;
      renderNewProjectIntents();
      const row = [...document.querySelectorAll("fieldset[data-new-intent-id]")].find(item => item.dataset.newIntentId === suggestion.acquisition_intent_id);
      if (row) {
        const check = row.querySelector('input[type="checkbox"]'); check.checked = true; row.dataset.intentSelected = "true";
        requestAnimationFrame(() => row.querySelector('input[data-target-hours]')?.focus());
      }
      document.querySelector("#project-create-feedback").textContent = "Cible choisie. Indiquez votre objectif total sur une ou plusieurs nuits, puis confirmez le départ sans images si c’est votre cas. Enregistrez le projet et relancez l’analyse pour préparer une mission.";
    });
    const details = document.createElement("details");
    const summary = document.createElement("summary"); summary.textContent = "Pourquoi cette cible et ce filtre ?";
    details.append(summary, advice);
    if (suggestion.equipment_match) {
      const material = suggestion.equipment_match;
      const match = document.createElement("p");
      match.textContent = `${material.framing.label} ${material.extent_scope}`;
      details.append(match);
    }
    if (suggestion.lunar_assessment) {
      const lunar = document.createElement("p");
      lunar.textContent = suggestion.lunar_assessment.notice;
      details.append(lunar);
      const values = document.createElement("p");
      values.dataset.proOnly = "true";
      values.textContent = `Lune · ${suggestion.lunar_assessment.central_wavelength_nm} nm / ${suggestion.lunar_assessment.fwhm_nm} nm : Rayleigh ${suggestion.lunar_assessment.rayleigh_relative_index.toPrecision(3)}, Mie ${suggestion.lunar_assessment.mie_relative_index.toPrecision(3)}.`;
      details.append(values);
    }
    card.append(title, figure, reference, timing, filter, why, difficulty, choose, details); cards.append(card);
  }
  document.querySelector("#target-suggestions-title").focus();
}

function renderEquipmentCatalogue(catalogue) {
  const container = document.querySelector("#equipment-catalogue");
  container.replaceChildren();
  if (!catalogue) return;
  const details = document.createElement("details");
  const summary = document.createElement("summary"); summary.textContent = "Comprendre les correspondances avec mon matériel";
  const notice = document.createElement("p"); notice.textContent = catalogue.notice;
  details.append(summary, notice);
  if (catalogue.extended_catalogue) {
    const browse = document.createElement("a");
    browse.href = `/catalogue?equipment=${encodeURIComponent(catalogue.equipment_id)}`;
    browse.textContent = `Rechercher parmi les ${catalogue.extended_catalogue.records.toLocaleString("fr-CH")} fiches du catalogue étendu`;
    browse.target = "_blank"; browse.rel = "noopener noreferrer"; details.append(browse);
  }
  const geometry = catalogue.geometry;
  const field = document.createElement("p");
  field.textContent = geometry.status === "nominal"
    ? `Champ approximatif : ${geometry.field_width_deg.toFixed(2)}° × ${geometry.field_height_deg.toFixed(2)}°. ${geometry.assumptions}`
    : geometry.reason;
  details.append(field);
  for (const family of catalogue.reference_filter_families || []) {
    const reference = document.createElement("p");
    reference.textContent = `Référence LRGB documentée : ${family.manufacturer} ${family.name}. Sa présence dans le catalogue ne confirme pas que vous possédez ce modèle et ne l’active pas pour une mission. `;
    const source = document.createElement("a"); source.href = catalogue.sources[family.source_id].url;
    source.textContent = "Fiche du fabricant"; source.target = "_blank"; source.rel = "noopener noreferrer";
    reference.append(source); details.append(reference);
  }
  for (const target of catalogue.targets) {
    const item = document.createElement("details");
    const heading = document.createElement("summary"); heading.textContent = target.name;
    const size = document.createElement("p");
    size.textContent = target.extent_arcmin == null ? "Étendue photographique non documentée."
      : `Étendue ${target.extent_bound === "lower_limit" ? "supérieure à" : "cataloguée approximative :"} ${target.extent_arcmin} minutes d’arc. ${target.difficulty}.`;
    const content = document.createElement("p");
    content.textContent = `${target.scope} ${target.framing.label} ${target.advice}`;
    const filters = document.createElement("p");
    filters.textContent = `Approche retenue : ${target.filter_types.join(" / ")}. ` +
      (target.confirmed_filters.length ? target.confirmed_filters.map(filter => filter.label).join(" ") : "Références exactes et possession des filtres à confirmer.");
    const support = document.createElement("p");
    support.textContent = target.project_supported ? "Projet présent dans cette bêta pour certaines configurations ; vérifier les filtres pris en charge puis relancer l’analyse."
      : "Fiche de référence uniquement : cette bêta ne propose pas encore de mission pour cette cible.";
    const source = document.createElement("a");
    source.href = catalogue.sources[target.extent_source].url;
    source.textContent = "Source des dimensions ou de la nature de la cible";
    source.target = "_blank"; source.rel = "noopener noreferrer";
    item.append(heading, size, content, filters, support, source); details.append(item);
  }
  const limits = document.createElement("p"); limits.textContent = catalogue.limits.join(" ");
  details.append(limits); container.append(details);
}


// Explicit read-only copy identification. No browser pointer or guessed profile state.
const dataContextUI = {generation: 0, controller: null};
function openDataContext(fromObservations = false) {
  const dialog = document.querySelector('#data-context-dialog');
  if (dialog.open) return;
  if (fromObservations) document.querySelector('#saved-observations-dialog').close();
  document.querySelector('#data-context-back').hidden = !fromObservations;
  dialog.showModal();
  loadDataContext();
}
async function loadDataContext() {
  dataContextUI.controller?.abort();
  const controller = dataContextUI.controller = new AbortController();
  const generation = ++dataContextUI.generation;
  const dialog = document.querySelector('#data-context-dialog');
  const current = () => generation === dataContextUI.generation && dialog.open;
  const status = document.querySelector('#data-context-status');
  const details = document.querySelector('#data-context-details');
  const technical = document.querySelector('#data-context-technical');
  const retry = document.querySelector('#data-context-retry');
  const host = document.querySelector('#data-context-host');
  const hostNote = document.querySelector('#data-context-host-note');
  details.hidden = technical.hidden = retry.hidden = host.hidden = hostNote.hidden = true;
  for (const id of ['#data-context-version', '#data-context-directory', '#data-context-executable', '#data-context-host-kit', '#data-context-host-data', '#data-context-host-note']) document.querySelector(id).textContent = '';
  document.querySelector('#data-context-directory-label').textContent = 'Dossier de données utilisé';
  status.textContent = 'Lecture de la version et du dossier de données…';
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch('/v1/data-context', {method: 'GET', cache: 'no-store', signal: controller.signal});
    if (!response.ok) throw new Error('data_context_unavailable');
    const data = await response.json();
    if (!current()) return;
    if (![data.runtime?.version, data.runtime?.build, data.data_directory, data.application_executable]
      .every(value => typeof value === 'string' && value.trim())) throw new Error('invalid_data_context');
    document.querySelector('#data-context-version').textContent = `${data.runtime.version} · ${data.runtime.build}`;
    document.querySelector('#data-context-directory').textContent = data.data_directory;
    document.querySelector('#data-context-executable').textContent = data.application_executable;
    const copy = data.private_copy;
    if (copy?.status === 'provided_by_launcher') {
      if (![copy.host?.kit_directory, copy.host?.data_directory].every(value => typeof value === 'string' && value.trim())) throw new Error('invalid_host_context');
      document.querySelector('#data-context-host-kit').textContent = copy.host.kit_directory;
      document.querySelector('#data-context-host-data').textContent = copy.host.data_directory;
      document.querySelector('#data-context-directory-label').textContent = 'Chemin interne utilisé dans Windows Sandbox';
      host.hidden = hostNote.hidden = false;
      hostNote.textContent = 'Emplacements sur votre PC transmis par le lanceur de ce kit. Le chemin interne de Sandbox peut être identique dans plusieurs copies ; comparez les dossiers sur votre PC pour les distinguer.';
      if (copy.host.storage_mode === 'stable_private_beta') hostNote.textContent = 'Vos données bêta sont conservées en dehors du programme. Les versions prévues pour ce mode retrouvent ce même dossier, sans nouveau transfert. Les anciennes copies de test restent indépendantes.';
    } else if (copy?.status === 'unavailable' || /^C:\\NightMerit(?:Results|Data)\\profil\\?$/i.test(data.data_directory)) {
      hostNote.hidden = false;
      hostNote.textContent = 'Le dossier du kit sur votre PC n’a pas pu être identifié. Dans Windows Sandbox, le chemin C:\\NightMeritResults\\profil est commun à plusieurs copies : vérifiez le dossier depuis lequel vous avez lancé le kit. Aucun emplacement sur votre PC n’a été deviné.';
      if (/^C:\\NightMeritData\\profil\\?$/i.test(data.data_directory)) hostNote.textContent = 'Le dossier de vos données bêta sur le PC n’a pas pu être identifié. Aucun emplacement sur votre PC n’a été deviné.';
    }
    details.hidden = technical.hidden = false;
    status.textContent = data.launcher?.location_status === 'moved_or_unavailable'
      ? 'Cette copie a été déplacée. Le dossier indiqué est celui du démarrage. Fermez cette copie avec son lanceur d’arrêt, puis rouvrez-la depuis son dossier actuel.'
      : 'L’application actuellement ouverte utilise le dossier indiqué ci-dessous.';
  } catch (_) {
    if (!current()) return;
    status.textContent = 'Impossible d’identifier le dossier pour le moment. Cela ne signifie pas que vos données sont absentes. Réessayez la lecture.';
    retry.hidden = false;
  } finally { clearTimeout(timer); }
}
// This entry is a read-only guide. Starting the assistant remains an explicit
// action in the kit folder after the observing application has been closed.
function openBackupGuide() {
  const dialog = document.querySelector('#backup-guide-dialog');
  if (dialog.open) return;
  const copyName = document.querySelector('#copy-identity-banner .copy-name')?.textContent?.trim();
  document.querySelector('#backup-guide-copy').textContent = copyName
    ? `Copie à sauvegarder : ${copyName}` : 'Utilisez l’assistant du même dossier que cette application.';
  dialog.showModal();
}
document.querySelector('#backup-guide-open').addEventListener('click', openBackupGuide);
document.querySelector('#backup-guide-close').addEventListener('click', () => document.querySelector('#backup-guide-dialog').close());
document.querySelector('#backup-guide-context').addEventListener('click', () => {
  document.querySelector('#backup-guide-dialog').close();
  openDataContext();
});

document.querySelector('#data-context-open').addEventListener('click', () => openDataContext());
document.querySelector('#data-context-footer').addEventListener('click', () => openDataContext());
document.querySelector('#saved-observations-data-context').addEventListener('click', () => openDataContext(true));
document.querySelector('#data-context-close').addEventListener('click', () => document.querySelector('#data-context-dialog').close());
document.querySelector('#data-context-retry').addEventListener('click', loadDataContext);
document.querySelector('#data-context-dialog').addEventListener('close', () => {
  dataContextUI.generation++;
  dataContextUI.controller?.abort();
});
document.querySelector('#data-context-back').addEventListener('click', () => {
  document.querySelector('#data-context-dialog').close();
  openSavedObservationLibrary();
});
// End copy identification.

updateHistoryFilterSummary();
// End Outcome History.

function analysisTimeLabel(value) {
  if (typeof value !== "string") return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}):\d{2}(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  return m ? m[3]+"."+m[2]+"."+m[1]+" à "+m[4]+" UTC"+(m[5] === "Z" ? "" : m[5]) : "";
}
function noCandidateMessage(payload, timeZone = null) {
  const refusal = payload.target_refusal;
  if (refusal?.code === "target_below_minimum_altitude"
      && Number.isFinite(refusal.minimum_altitude_deg) && refusal.sample_count > 0) {
    const range = [refusalTimeLabel(refusal.window_start, timeZone), refusalTimeLabel(refusal.window_end, timeZone)].filter(Boolean).join(" → ");
    return ["Cible trop basse sur ce créneau",
      refusal.catalog_key+" est trop basse sur le créneau choisi. NightMerit exige une hauteur d’au moins "+refusal.minimum_altitude_deg+"°.",
      (range ? "Créneau demandé : "+range+". " : "")+"Aucun échantillon des fenêtres évaluées n’atteint le seuil d’altitude. Ce motif ne conclut pas à la qualité de la météo."];
  }
  if (refusal?.code === "target_window_unavailable") {
    return ["Aucune fenêtre évaluable pour cette cible",
      "Aucune fenêtre n’a pu être retenue pour "+refusal.catalog_key+" avec la disponibilité choisie.",
      "La cause physique précise n’est pas établie par les preuves disponibles. Vérifiez les horaires et la visibilité de la cible ; aucun projet n’a été modifié."];
  }
  const labels = {
    non_positive_evaluation_score: "le score d’évaluation est nul ou négatif",
    legacy_read_only: "ce projet ancien est consultable mais ne peut pas autoriser une nouvelle mission",
    modern_provenance_missing: "les informations du projet d’acquisition sont incomplètes",
    legacy_project_completed: "l’objectif du projet est déjà atteint",
    intent_targets_completed: "les objectifs des acquisitions sont déjà atteints",
  };
  const reasons = (payload.rejected_targets || []).map(item =>
    (item.target || item.catalog_key)+" : "+(labels[item.basis] || "motif de rejet non reconnu par cette interface")+".");
  return [partialMessages.no_candidate[0], partialMessages.no_candidate[1],
    reasons.join(" ") || "Aucun motif précis n’a été conservé pour cette analyse. Il n’est pas possible d’attribuer ce refus à la météo, au matériel ou aux horaires."];
}
const analysisHistoryState = {generation: 0, before: null};
async function loadAnalysisHistory(more = false) {
  const dialog = document.querySelector("#analysis-history-dialog");
  const generation = ++analysisHistoryState.generation;
  const current = () => dialog.open && generation === analysisHistoryState.generation;
  const message = document.querySelector("#analysis-history-message");
  const list = document.querySelector("#analysis-history-list");
  document.querySelector("#analysis-history-next").hidden = true;
  if (!more) {
    list.replaceChildren();
    document.querySelector("#analysis-history-detail").replaceChildren();
    analysisHistoryState.before = null;
  }
  message.textContent = "Lecture des analyses enregistrées…";
  try {
    const params = new URLSearchParams({limit: "20"});
    if (more && analysisHistoryState.before) params.set("before", analysisHistoryState.before);
    const response = await fetch("/v1/analysis-history?"+params, {cache: "no-store"});
    if (!response.ok) throw new Error("unavailable");
    const data = await response.json();
    if (!current()) return;
    for (const record of data.items) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary-button";
      button.textContent = "Calcul du " + savedObservationTime(record.created_at_utc, refusalSiteTimezone(record.result, {archived:true, request:record.request}))+" — "+readableTargetName(record.request.selected_project_id || record.result.target || "Analyse de nuit");
      button.addEventListener("click", () => renderArchivedAnalysis(record));
      list.append(button);
    }
    analysisHistoryState.before = data.next_before;
    document.querySelector("#analysis-history-next").hidden = !data.next_before;
    message.textContent = list.childElementCount ? "Choisissez une analyse pour relire son résultat." : "Aucune analyse archivée. Les analyses des anciens kits ne peuvent pas être reconstituées après coup.";
  } catch (_) {
    if (current()) message.textContent = "Les analyses enregistrées ne peuvent pas être lues. Aucun enregistrement existant n’a été modifié.";
  }
}
function archivedRequestedRange(record, timeZone) {
  const availability = record.request?.availability;
  let start = availability?.start, end = availability?.end;
  // Local form values must use the archived site zone, never the computer's zone.
  if (!start && !end && availability?.mode === "fixed_window"
      && availability.start_local && availability.end_local) {
    const historicalZone = record.result?.weather_trust?.timezone || record.request?.location?.timezone;
    if (!historicalZone) return "";
    try {
      const startWall = availability.start_local, endWall = availability.end_local;
      localDateTimeParts(startWall); localDateTimeParts(endWall);
      let normalizedEnd = endWall;
      // Match the server's overnight rule for an end earlier on the same date.
      if (startWall.slice(0, 10) === endWall.slice(0, 10) && endWall < startWall) {
        const parts = localDateTimeParts(endWall);
        normalizedEnd = new Date(utcMilliseconds(parts.year, parts.month, parts.day + 1,
          parts.hour, parts.minute)).toISOString().slice(0, 16);
      }
      const nominal = Date.parse(normalizedEnd + "Z") - Date.parse(startWall + "Z");
      if (nominal <= 0 || nominal > 86400000) return "";
      start = localDateTimeToUtc(startWall, historicalZone);
      end = localDateTimeToUtc(normalizedEnd, historicalZone);
    } catch (_) { return ""; }
  }
  // Only explicit archived bounds are evidence; never reconstruct a former night.
  const aware = value => typeof value === "string" && /(?:Z|[+-]\d{2}:\d{2})$/.test(value);
  if (!aware(start) || !aware(end) || !Number.isFinite(Date.parse(start))
      || !Number.isFinite(Date.parse(end)) || Date.parse(end) <= Date.parse(start)) return "";
  return `Vos horaires demandés : ${refusalTimeLabel(start, timeZone)} → ${refusalTimeLabel(end, timeZone)} · ${timeZone}.`;
}

function renderArchivedAnalysis(record) {
  const root = document.querySelector("#analysis-history-detail");
  root.replaceChildren();
  const payload = record.result;
  const timeZone = refusalSiteTimezone(payload, {archived:true, request:record.request});
  const message = payload.status === "no_candidate" ? noCandidateMessage(payload, timeZone)
    : payload.status === "no_productive_window" ? actionabilityRefusalMessage(payload.actionability_refusal, timeZone)
    : payload.status === "no_mission" && payload.creation_refusal ? creationRefusalMessage(payload, timeZone)
    : payload.status === "weather_refused"
      ? [payload.weather_decision?.presentation?.label, payload.weather_decision?.presentation?.summary]
      : partialMessages[payload.status] || ["Résultat enregistré", "Consultez les détails de cette analyse archivée."];
  if (!payload.weather_trust?.timezone && !record.request?.location?.timezone) {
    const note = document.createElement("p");
    note.className = "refusal-window";
    note.textContent = "Fuseau historique non enregistré : horaires affichés en UTC.";
    root.append(note);
  }
  const concise = simpleProductivityRefusal(payload);
  const title = appliedUiMode === "simple" && concise ? concise[0] : message[0];
  const body = concise ? `${concise[1]} Votre projet est conservé.` : message[1];
  for (const [tag, value] of [["h3", title], ["p", body], ["p", archivedRequestedRange(record, timeZone)], ["p", refusalEvaluatedRange(payload, timeZone)]]) {
    if (!value) continue;
    const node = document.createElement(tag);
    node.textContent = value;
    root.append(node);
  }
  if (typeof renderRefusalEvidence === "function" && (payload.actionability_refusal || payload.refusal_weather || targetedIntentAssessments(payload).some(item=>item.actionability_refusal))) {
    const evidence = document.createElement("div"); evidence.className="refusal-summary";
    renderRefusalEvidence(evidence,payload,timeZone,{includeRange: !refusalEvaluatedRange(payload,timeZone)});root.append(evidence);
  }
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Comprendre le résultat";
  details.setAttribute("data-mode-disclosure", "");
  details.open = appliedUiMode === "pro";
  const explanation = document.createElement("p");
  explanation.className = "refusal-evidence";
  explanation.textContent = [message[1], message[2]].filter(value => value && value !== body).join("\n\n");
  const raw = document.createElement("details");
  const rawSummary = document.createElement("summary");
  rawSummary.textContent = "Données brutes archivées (horaires ISO d’origine)";
  raw.append(rawSummary);
  const content = document.createElement("pre");
  content.style.whiteSpace = "pre-wrap";
  content.style.overflowWrap = "anywhere";
  content.textContent = JSON.stringify({horaires_et_configuration: record.request, resultat: record.result}, null, 2);
  raw.append(content);
  details.append(summary, explanation, raw);
  root.append(details);
}
document.querySelectorAll("[data-open-analysis-history]").forEach(button => button.addEventListener("click", () => {
  document.querySelector("#analysis-history-dialog").showModal();
  loadAnalysisHistory();
}));
document.querySelector("#analysis-history-close").addEventListener("click", () => document.querySelector("#analysis-history-dialog").close());
document.querySelector("#analysis-history-dialog").addEventListener("close", () => {
  // A queued close event from the previous opening must not cancel a new read.
  if (!document.querySelector("#analysis-history-dialog").open) analysisHistoryState.generation += 1;
});
document.querySelector("#analysis-history-next").addEventListener("click", () => loadAnalysisHistory(true));

photoElement("choice").addEventListener("change", event => {
  photoAddition.selected = photoAddition.sessions.find(item => item.execution.execution_id === event.target.value) || null;
  photoElement("frames").value = ""; photoElement("seconds").value = "";
  photoMessage(""); renderPhotoAddition();
});
for (const id of ["frames", "seconds"]) photoElement(id).addEventListener("input", () => {photoMessage(""); renderPhotoAddition();});
photoElement("submit").addEventListener("click", submitPhotoAddition);
photoElement("close").addEventListener("click", () => { if (!photoAddition.busy) photoElement("dialog").close(); });
photoElement("dialog").addEventListener("cancel", event => { if (photoAddition.busy) event.preventDefault(); });

function initializeStoredSession() {
  try { applyUiMode(localStorage.getItem(UI_MODE_KEY)); } catch (_) {}
  restoreFieldObservationLock();
  restorePendingFieldObservationInventory();
  if (restorePendingAcceptanceAttempt()) showUnresolvedAcceptance();
  else loadConfiguration();
}
if (globalThis.NightMeritStorageReady) {
  globalThis.NightMeritStorageReady.then(available => {
    if (available) initializeStoredSession();
    else loadConfiguration(); // Fetch guard reports the durable identity refusal.
  });
} else initializeStoredSession();

// Age a displayed verification without turning an old result into a fresh one.
setInterval(() => { if (ui.mission.open) renderSavedMissionWeather(); }, 60000);
