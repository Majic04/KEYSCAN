/* ================================================================ fenêtres
   openModal(html)          une boîte au centre (ou un volet à droite avec kind = "sheet")
   ask({...})               remplace confirm() et prompt() : renvoie la réponse, ou null si on annule
   openNew()                nouveau dossier
   openImport()             plusieurs candidats d'un coup (un dossier par candidat)
   openKwEditor(dossier)    les mots-clés d'un dossier
   showEvidence(...)        la preuve d'un mot-clé : extraits et images des pages
   openWho, openMenu        les petits menus (profil, actions d'un dossier) */
let modalResolve = null;
function openModal(html, kind = "box"){
  const m = $("#modal"); m.className = kind; m.innerHTML = html; m.scrollTop = 0;
  $("#mwrap").classList.add("on"); $("#mwrap").setAttribute("aria-hidden", "false");
  setTimeout(() => { const f = m.querySelector("[autofocus]") || m.querySelector(".x"); f && f.focus(); }, 60);
}
function closeModal(val){
  $("#mwrap").classList.remove("on"); $("#mwrap").setAttribute("aria-hidden", "true");
  if(kwEditing){ kwEditing = null; load(false); }        // les résultats tiennent compte des nouveaux mots-clés
  if(modalResolve){ const r = modalResolve; modalResolve = null; r(val ?? null); }
}
const closeX = `<button class="icon x" data-close aria-label="Fermer">${ic("x")}</button>`;
/* boîte de dialogue maison (remplace confirm/prompt) */
function ask({title, text = "", input = null, ok = "Valider", danger = false, secret = false}){
  openModal(`<h3>${esc(title)}</h3>${text ? `<p class="msub">${esc(text)}</p>` : ""}
    <form id="askForm">${input !== null ? `<input class="field mt" id="askInput" value="${esc(input)}" ${secret ? 'type="password" inputmode="numeric" autocomplete="off"' : ""} autofocus>` : ""}
    <div class="actions"><button type="button" class="btn plain" data-close>Annuler</button>
    <button class="btn ${danger ? "danger" : "pen"}" type="submit" ${input === null ? "autofocus" : ""}>${esc(ok)}</button></div></form>`);
  return new Promise(res => { modalResolve = res; });
}

/* nouveau dossier : nom, mots-clés de départ, documents */
let newFiles = [], newKwSrc = "default";
function openNew(){
  newFiles = [];
  const nDef = state.keywords.length, others = state.dossiers.filter(d => d.keywords.length);
  newKwSrc = nDef ? "default" : "none";
  const opt = (v, label) => `<button type="button" data-kwsrc="${v}" aria-pressed="${newKwSrc === v}">${label}</button>`;
  openModal(`${closeX}<h3>Nouveau dossier</h3><p class="msub">Il sera rangé dans les dossiers de ${esc(currentOp || "")}.</p>
    <form id="newForm" autocomplete="off">
      <label class="flabel" for="newName">Nom du candidat</label>
      <input class="field" id="newName" autofocus>
      <span class="flabel">Mots-clés recherchés</span>
      <div class="choice" role="group" aria-label="Mots-clés de départ">${nDef ? opt("default", `Liste par défaut (${nDef})`) : ""}${others.length ? opt("copy", "Copier un dossier") : ""}${opt("none", "Aucun")}</div>
      ${others.length ? `<select class="field mt" id="kwCopy" hidden aria-label="Dossier à copier">${others.map(d => `<option value="${d.id}">${esc(d.name)} (${kwN(d.keywords.length)})</option>`).join("")}</select>` : ""}
      <input class="field mt" id="newTerms" placeholder="${nDef || others.length ? "Mots-clés en plus" : "Mots-clés"}, séparés par des virgules (« robotique*3/12 » : poids 3, max 12)" aria-label="Mots-clés en plus">
      <button type="button" class="drop" data-drop="new">${ic("upload")}<span id="newHint">Déposez ses documents (PDF, images ou .zip)</span></button>
      <div class="files" id="newFiles"></div>
      <div class="actions"><button type="button" class="btn plain" data-action="import">${ic("folder")}Importer un dossier ou des .zip</button>
        <button class="btn pen" type="submit" id="newOk" disabled>Créer le dossier</button></div>
    </form>`);
}
function showNewFiles(){
  $("#newFiles").textContent = newFiles.map(f => f.name).join(", ");
  $("#newHint").textContent = newFiles.length ? `${plural(newFiles.length, "fichier")} prêt${newFiles.length > 1 ? "s" : ""}, cliquez pour en ajouter` : "Déposez ses documents (PDF, images ou .zip)";
  $("#newOk").disabled = !newFiles.length || !$("#newName").value.trim();      // il faut un nom et au moins un document
}

/* importer un dossier (ou des .zip) : trois façons de ranger les documents en dossiers KeyScan */
const IMPORT_MODES = {
  dossiers: {label:"Un par sous-dossier", hint:"Chaque sous-dossier devient un dossier KeyScan.",
    tree:[["Candidats", ""], ["Dupont Marie", "cv.pdf, relevé.jpg", "→ dossier « Dupont Marie »"], ["Martin Paul", "lettre.pdf", "→ dossier « Martin Paul »"]]},
  un: {label:"Tout dans un seul", hint:"Tous les documents vont dans un seul dossier KeyScan, nommé comme le dossier importé.",
    tree:[["Dupont Marie", "cv.pdf, lettre.pdf, relevé.jpg", "→ un dossier « Dupont Marie »"]]},
  fichiers: {label:"Un par fichier", hint:"Chaque PDF ou image devient son propre dossier KeyScan, nommé comme le fichier.",
    tree:[["Candidats", ""], ["", "dupont.pdf", "→ dossier « dupont »"], ["", "martin.pdf", "→ dossier « martin »"]]},
};
let importMode = "dossiers", importFiles = [];
function openImport(files){
  importFiles = files || [];
  const nDef = state.keywords.length;
  openModal(`${closeX}<h3>Importer</h3>
    <p class="msub">Un dossier de PDF ou d'images, ou des .zip. Les dossiers KeyScan créés ${nDef ? `reçoivent votre liste par défaut (${kwN(nDef)})` : "n'ont pas encore de mot-clé"} et sont lus aussitôt.</p>
    <span class="flabel">Ranger les documents</span>
    <div class="choice" role="group" aria-label="Ranger les documents">${Object.entries(IMPORT_MODES).map(([m, x]) =>
      `<button type="button" data-imode="${m}" aria-pressed="${m === importMode}">${x.label}</button>`).join("")}</div>
    <div id="importHow">${importHow()}</div>
    <button type="button" class="drop" data-drop="import" id="importDrop">${ic("folder")}<span id="importHint">${importHint()}</span></button>
    <div class="actions"><button type="button" class="btn" data-action="import-zip">${ic("upload")}Choisir des .zip</button>
      <button type="button" class="btn pen" data-action="import-go" id="importGo" ${importFiles.length ? "" : "disabled"}>Importer</button></div>`);
}
function importHow(){
  const x = IMPORT_MODES[importMode];
  return `<p class="hint">${x.hint}</p><div class="tree" aria-hidden="true">${x.tree.map(([folder, files, result], i) =>
    `<span class="${i && folder ? "sub" : i ? "sub file" : ""}">${folder ? ic("folder") + esc(folder) : ""}${files ? `<small>${esc(files)}</small>` : ""}${result ? `<em>${esc(result)}</em>` : ""}</span>`).join("")}</div>`;
}
function importHint(){
  if(!importFiles.length) return "Déposez un dossier ou des .zip ici, ou cliquez pour choisir un dossier";
  const zips = importFiles.filter(f => /\.zip$/i.test(f.path)).length;
  return `${plural(importFiles.length, "fichier")} prêt${importFiles.length > 1 ? "s" : ""}${zips ? ` (dont ${plural(zips, "archive")} .zip)` : ""} : cliquez sur Importer`;
}
function setImportFiles(files){
  importFiles = files;
  const hint = $("#importHint"); if(!hint) return openImport(files);
  hint.textContent = importHint(); $("#importGo").disabled = !files.length;
}

/* mots-clés d'un dossier */
let kwEditing = null;
async function openKwEditor(did){
  const d = state.dossiers.find(x => x.id === did); if(!d) return;
  kwEditing = did;
  const others = state.dossiers.filter(x => x.id !== did && x.keywords.length);
  openModal(`${closeX}<h3>Mots-clés du dossier</h3><p class="msub">${esc(d.name)}. Cette liste ne concerne que ce dossier.</p>
    <form class="addline" id="dkwForm" autocomplete="off" style="margin-top:18px">
      <label for="dkwInput" class="sr">Nouveau mot-clé</label><input id="dkwInput" placeholder="Ajouter un mot-clé" autofocus>
      <button class="btn pen" type="submit">Ajouter</button></form>
    <div class="terms" id="dchips">${d.keywords.map(k => tagHtml(k, false, "del-dkw")).join("")}</div>
    <p class="count" id="dcount">${d.keywords.length ? kwN(d.keywords.length) : "Collez une liste pour tout ajouter d'un coup."}</p>
    <p class="hint">${WEIGHT_TIP}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:18px">
      ${state.keywords.length ? `<button class="btn" data-action="kw-default">${ic("plus")}Ajouter la liste par défaut (${state.keywords.length})</button>` : ""}
      ${others.length ? `<select class="field" id="kwFrom" style="width:auto;max-width:260px;height:36px" aria-label="Dossier à copier">
          ${others.map(x => `<option value="${x.id}">${esc(x.name)} (${kwN(x.keywords.length)})</option>`).join("")}</select>
        <button class="btn" data-action="kw-copy">${ic("swap")}Copier ses mots-clés</button>` : ""}</div>
    <div class="actions"><button class="btn pen" data-close>Terminé</button></div>`);
}
async function refreshKwEditor(){
  const list = await api(`/api/keywords?dossier=${kwEditing}`);
  const box = $("#dchips"); if(!box) return;
  const have = new Set([...box.children].map(c => c.dataset.id));
  box.innerHTML = list.map(k => tagHtml(k, !have.has(String(k.id)), "del-dkw")).join("");
  $("#dcount").textContent = list.length ? kwN(list.length) : "Aucun mot-clé : rien ne sera recherché dans ce dossier.";
}
async function addDossierKeywords(text){
  if(!text.trim()) return;
  const r = await jpost("/api/keywords", {terms:text, dossier:kwEditing});
  toast(r.added.length ? `${kwN(r.added.length)} ajouté${r.added.length > 1 ? "s" : ""}` : "Déjà dans la liste");
  await refreshKwEditor();
}

/* preuve d'un mot-clé : volet à droite */
async function showEvidence(did, kid, docId){
  const d = state.dossiers.find(x => x.id === did), k = d.keywords.find(x => x.id === kid);
  let c = await api(`/api/dossiers/${did}/keyword/${kid}`);
  // filtre « Seulement dans les tableaux » : la décision et les occurrences des tableaux seulement
  const filtered = tablesOnly, everything = c.occurrences;
  if(filtered) c = {...view(c), occurrences: c.occurrences.filter(o => o.table)};
  const s = state.settings, found = c.count > 0;
  let why = {
    present: `Lu tel quel dans les documents. Présent à partir de ${s.present_thr} %.`,
    a_verifier: "Un mot proche a été lu, ou la lecture est incertaine. Regardez l'image pour trancher.",
    absent_douteux: c.count ? "" : "Rien n'a été trouvé, mais la lecture d'un document est incertaine (scan difficile, page lue en partie, document illisible ou mot très court).",
    absent: `Rien n'a été trouvé, et les documents sont bien lus (qualité ${Math.round(c.reliability)} %).`,
  }[c.decision];
  if(filtered && c.decision === "absent") why = "Pas lu dans un tableau.";
  const src = o => o.source === "ocr" ? "lu sur l'image" : "texte du PDF";
  const card = o => `<div class="occ">
      <p class="meta"><b>${esc(o.filename)}</b>, page ${o.page}, ${src(o)}, ${Math.round(o.score * 100)} %${o.table ? ` <span class="in-table">dans un tableau</span>` : ""}</p>
      <figure><img class="zoom" loading="lazy" src="/api/documents/${o.doc_id}/page/${o.page}.png?kw=${kid}&crop=${o.box.map(v => v.toFixed(4)).join(",")}" alt="Le mot dans le document, page ${o.page}">
        <img class="full" loading="lazy" src="/api/documents/${o.doc_id}/page/${o.page}.png?kw=${kid}" alt="Page ${o.page} de ${esc(o.filename)}"></figure>
      <button class="textlink" data-wide>Voir la page entière</button>
      <p class="ctx">… ${esc(o.context).replace(/\[\[(.*?)\]\]/, (m, w) => `<span class="hl ${o.certain === false || o.score * 100 < s.present_thr ? "rev" : "ok"}">${w}</span>`)} …</p>
      ${o.certain === false ? `<p class="read">Lu : « ${esc(o.text)} », proche de « ${esc(k.term)} » sans être identique.</p>` : ""}</div>`;
  // les occurrences lues dans un tableau d'abord (« Date » dans un tableau compte plus qu'en bas de page)
  c.occurrences.sort((a, b) => (b.table ? 1 : 0) - (a.table ? 1 : 0));
  // une seule ligne sur les tableaux ; scope = toutes les occurrences concernées (dossier, ou ce document), filtre compris
  const tableLine = (list, scope) => { const n = list.filter(o => o.table).length;
    const violet = n ? " Cadre violet sur les images." : "";
    if(filtered){
      const hidden = scope.filter(o => !o.table).length;
      return `<p class="ev-filter"><span class="in-table">tableaux seulement</span> ${n ? `Lu ${n} fois dans un tableau` : "Pas lu dans un tableau"}${
        hidden ? ` · ${plural(hidden, "occurrence")} hors tableau masquée${hidden > 1 ? "s" : ""}.` : "."}${violet}</p>`;
    }
    const said = n === list.length ? (n > 1 ? `Lu ${n} fois, toutes dans un tableau` : "Lu 1 fois, dans un tableau")
      : `Lu ${list.length} fois, dont ${n} dans un tableau`;
    return n ? `<p class="ev-table"><span class="in-table">tableau</span> ${said}.${violet}</p>` : ""; };
  const dossierVerdict = `<span class="big">${found ? Math.round(c.score) : 0} %</span><span class="dec">${LONG[c.decision]}</span>`;

  // ouvert depuis le dossier : le verdict du dossier, toutes les occurrences
  if(!docId){
    openModal(`${closeX}<h3 class="ev-term"><span class="hl ${HL[c.decision] || ""}">${esc(k.term)}</span></h3><p class="msub">${esc(d.name)}</p>
      <div class="ev-top">${dossierVerdict}</div>${why ? `<p class="ev-why">${why}</p>` : ""}${tableLine(c.occurrences, everything)}
      ${c.occurrences.map(card).join("")}`, "sheet");
    return;
  }
  // ouvert depuis un document : d'abord le verdict DE CE DOCUMENT (il peut différer de celui du dossier :
  // « puisssance » est à vérifier ici, alors que « puissance » est présent ailleurs dans le dossier)
  const mine = c.occurrences.filter(o => o.doc_id === docId), others = c.occurrences.filter(o => o.doc_id !== docId);
  const x = d.documents.find(y => y.id === docId);
  const sure = o => o.certain !== false && o.score * 100 >= s.present_thr;
  const best = Math.max(0, ...mine.map(o => o.score * 100));
  const docDecision = mine.some(sure) ? "present" : best >= s.review_thr ? "a_verifier" : mine.length ? "absent_douteux" : "absent";
  const docScore = docDecision === "present" ? best : Math.min(best, s.present_thr - 1);
  const docWhy = {
    present: "Lu tel quel dans ce document.",
    a_verifier: "Un mot proche a été lu dans ce document, sans être identique. Regardez l'image pour trancher.",
    absent_douteux: "Un mot ressemblant a été lu dans ce document, mais trop différent pour être retenu.",
    absent: "Pas trouvé dans ce document.",
  }[docDecision];
  openModal(`${closeX}<h3 class="ev-term"><span class="hl ${HL[docDecision] || ""}">${esc(k.term)}</span></h3>
    <p class="msub">${esc(x ? x.filename : "")}, dossier ${esc(d.name)}</p>
    <div class="ev-top"><span class="big">${Math.round(docScore)} %</span><span class="dec">${LONG[docDecision]} <small>dans ce document</small></span></div>
    <p class="ev-why">${docWhy}</p>${tableLine(mine, everything.filter(o => o.doc_id === docId))}
    <p class="ev-dossier">Dans tout le dossier : <span class="hl ${HL[c.decision] || ""}">${LONG[c.decision]}</span>, ${found ? Math.round(c.score) : 0} %${
      c.decision !== docDecision ? (others.length ? `, d'après ${plural(new Set(others.map(o => o.doc_id)).size, "autre document")}.` : ".") : "."}</p>
    ${mine.map(card).join("")}
    ${others.length ? `<h4 class="ev-sep">Autres documents du dossier</h4>${others.map(card).join("")}` : ""}`, "sheet");
}

/* menus */
function openWho(btn){
  const m = $("#menu"), ops = state.settings.operators || [], own = state.owners || {};
  m.innerHTML = ops.map(o => `<button data-switch="${esc(o)}" role="menuitemradio" aria-checked="${o === currentOp}">
      <span class="ini" style="${profStyle(o)}">${esc(initials(o))}</span><span class="whoami">${esc(o)}<small>${plural(own[o] || 0, "dossier")}</small></span>
      ${o === currentOp ? ic("check", "check") : ""}</button>`).join("") +
    `<hr><button data-go="#/reglages">${ic("sliders")}Réglages</button><button data-action="lock">${ic("lock")}Verrouiller</button>`;
  place(m, btn);
}
function place(m, btn){
  const r = btn.getBoundingClientRect();
  m.style.top = (r.bottom + 6) + "px";
  m.style.right = Math.max(10, innerWidth - r.right) + "px";
  m.classList.add("on");
}
async function switchTo(o){
  closeMenu();
  if(o === currentOp) return;
  await flushSettings();                                          // les réglages en cours vont au bon profil
  const sess = await api("/api/session");
  const pr = sess.profiles.find(x => x.name === o);
  if(!pr) return;
  showLock({step: pr.has_pin ? "pin" : "setup1", owner: o, len: pr.pin_len, cancelable: true});
}
async function enterProfile(o){
  currentOp = o; store.set("ks_op", o);
  hideLock();
  toast(`Profil de ${o}`);
  if(route().page === "dossier") location.hash = "#/dossiers";   // le dossier ouvert appartenait à l'autre profil
  lastPage = null; state.settings = {operators: state.settings.operators};
  await load(true);
}
function openMenu(btn, id){
  const m = $("#menu");
  m.innerHTML = `<button data-action="rename" data-id="${id}">${ic("edit")}Renommer</button>
    <button data-action="edit-kw" data-id="${id}">${ic("tag")}Mots-clés du dossier</button>
    <button data-action="add-folder" data-id="${id}">${ic("folder")}Ajouter un dossier de documents</button>
    ${(state.settings.operators || []).filter(o => o !== currentOp).map(o =>
      `<button data-action="give" data-id="${id}" data-to="${esc(o)}">${ic("swap")}Confier à ${esc(o)}</button>`).join("")}
    <hr><button class="del" data-action="delete" data-id="${id}">${ic("trash")}Supprimer le dossier</button>`;
  place(m, btn);
}
function closeMenu(){ $("#menu").classList.remove("on"); }
