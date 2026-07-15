(function(){
  const $ = (id) => document.getElementById(id);
  let records = [];
  let pendingImage = null;
  let pendingAvatar = null;
  let editingId = null;
  const avatarCache = {};

  const TAB_COLORS = ['#3C6E58', '#C98A3C', '#3B5B74'];
  function tabColor(str){
    str = str || '';
    let h = 0;
    for(let i=0;i<str.length;i++){ h = (h*31 + str.charCodeAt(i)) % 997; }
    return TAB_COLORS[h % TAB_COLORS.length];
  }
  function deptCode(dept){
    const m = (dept||'').match(/\(([0-9]{2,3}|2A|2B)\)/i);
    return m ? m[1].toUpperCase() : '—';
  }
  function esc(s){
    return (s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  // ---- Confirm / toast maison ----
  let confirmResolver = null;
  function showConfirm(message){
    return new Promise((resolve) => {
      confirmResolver = resolve;
      $('ffConfirmText').textContent = message;
      $('ffConfirmOverlay').style.display = 'flex';
    });
  }
  function resolveConfirm(value){
    $('ffConfirmOverlay').style.display = 'none';
    if(confirmResolver){ confirmResolver(value); confirmResolver = null; }
  }
  $('ffConfirmOk').addEventListener('click', () => resolveConfirm(true));
  $('ffConfirmCancel').addEventListener('click', () => resolveConfirm(false));

  let toastTimer = null;
  function showToast(message){
    const el = $('ffToast');
    el.textContent = message;
    el.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('visible'), 4000);
  }

  // ---- Connexion ----
  async function submitLogin(){
    const pw = $('ffLoginPw').value;
    $('ffLoginError').style.display = 'none';
    if(!pw){ showLoginError('Merci de saisir le mot de passe.'); return; }
    try{
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        credentials: 'include',
        body: JSON.stringify({password: pw})
      });
      const data = await res.json();
      if(res.ok && data.ok){
        $('ffLogin').style.display = 'none';
        document.getElementById('ff-root').style.display = 'block';
        loadRecords();
      } else {
        showLoginError(data.error || 'Mot de passe incorrect.');
      }
    }catch(e){
      showLoginError("Impossible de contacter le serveur. Vérifiez votre connexion.");
    }
  }
  function showLoginError(msg){
    $('ffLoginError').textContent = msg;
    $('ffLoginError').style.display = 'block';
  }
  $('ffLoginSubmit').addEventListener('click', submitLogin);
  $('ffLoginPw').addEventListener('keypress', e => { if(e.key === 'Enter') submitLogin(); });

  // ---- Consentement RGPD ----
  function addYears(ts, years){
    const d = new Date(ts);
    d.setFullYear(d.getFullYear() + years);
    return d.getTime();
  }
  function fmtDate(ts){
    if(!ts) return '—';
    return new Date(ts).toLocaleDateString('fr-FR', {day:'2-digit', month:'2-digit', year:'numeric'});
  }
  function consentStatus(rec){
    const start = rec.consentDate || rec.createdAt || Date.now();
    const expiry = addYears(start, 2);
    const daysLeft = Math.ceil((expiry - Date.now()) / 86400000);
    let state = 'ok';
    if(daysLeft < 0) state = 'expired';
    else if(daysLeft <= 30) state = 'soon';
    return {state, daysLeft, expiry};
  }
  function buildRenewalMailto(rec){
    const subject = encodeURIComponent("Renouvellement de votre consentement – conservation de votre CV");
    const body = "Bonjour " + (rec.prenom||'') + ",\n\n"
      + "Dans le cadre du RGPD, nous devons renouveler tous les deux ans le consentement des personnes dont nous conservons le CV.\n\n"
      + "Confirmez-vous être d'accord pour que nous continuions à conserver votre profil et vos coordonnées dans notre fichier de formateurs ?\n\n"
      + "Sans réponse de votre part, votre fiche sera supprimée conformément à nos obligations de limitation de la durée de conservation des données.\n\n"
      + "Cordialement,";
    return "mailto:" + (rec.email||'') + "?subject=" + subject + "&body=" + encodeURIComponent(body);
  }
  function renderConsentBox(rec){
    const st = consentStatus(rec);
    let line = "Consentement enregistré le " + fmtDate(rec.consentDate || rec.createdAt) + ". Échéance : " + fmtDate(st.expiry) + ".";
    if(st.state === 'soon') line += " ⚠ À renouveler dans " + st.daysLeft + " jour(s).";
    if(st.state === 'expired') line += " ⚠ Expiré depuis " + Math.abs(st.daysLeft) + " jour(s) — pensez à recontacter la personne ou à supprimer la fiche.";
    $('ffConsentLine').textContent = line;
    $('ffConsentEmailBtn').href = buildRenewalMailto(rec);
    $('ffConsentBox').style.display = 'block';
  }

  // ---- Données (API) ----
  async function loadRecords(){
    try{
      const res = await fetch('/api/records', {credentials:'include'});
      if(res.status === 401){ location.reload(); return; }
      records = await res.json();
    }catch(e){
      showToast("Impossible de charger les fiches. Vérifiez votre connexion.");
      records = [];
    }
    render();
  }
  async function saveRecord(rec){
    const res = await fetch('/api/records', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      credentials: 'include',
      body: JSON.stringify(rec)
    });
    if(res.status === 401){ location.reload(); return false; }
    const data = await res.json().catch(() => ({}));
    if(!res.ok){ showToast(data.error || "La sauvegarde a échoué."); return false; }
    return true;
  }
  async function deleteRecord(id){
    const res = await fetch('/api/records/' + encodeURIComponent(id), { method:'DELETE', credentials:'include' });
    if(res.status === 401){ location.reload(); return false; }
    if(!res.ok){ showToast("La suppression a échoué."); return false; }
    return true;
  }
  async function fetchPhoto(id, type){
    const cacheKey = id + ':' + type;
    if(avatarCache[cacheKey]) return avatarCache[cacheKey];
    try{
      const res = await fetch('/api/photo/' + encodeURIComponent(id) + '?type=' + type, {credentials:'include'});
      if(!res.ok) return null;
      const data = await res.json();
      avatarCache[cacheKey] = data.dataUrl;
      return data.dataUrl;
    }catch(e){ return null; }
  }

  // ---- Recherche / filtres ----
  function matches(rec){
    const text = ($('ffSearchText').value||'').toLowerCase().trim();
    const loc = ($('ffSearchLoc').value||'').toLowerCase().trim();
    const spec = ($('ffSearchSpec').value||'').toLowerCase().trim();
    if(text){
      const blob = [rec.nom,rec.prenom,rec.ville,rec.departement,rec.region,rec.specialite,rec.commentaire,rec.email,rec.telephone].join(' ').toLowerCase();
      if(!blob.includes(text)) return false;
    }
    if(loc){
      const blob = [rec.ville,rec.departement,rec.region].join(' ').toLowerCase();
      if(!blob.includes(loc)) return false;
    }
    if(spec){
      if(!(rec.specialite||'').toLowerCase().includes(spec)) return false;
    }
    if($('ffFilterConsent').checked){
      if(consentStatus(rec).state === 'ok') return false;
    }
    return true;
  }

  function render(){
    const grid = $('ffGrid');
    const filtered = records.filter(matches).sort((a,b)=> (b.createdAt||0)-(a.createdAt||0));
    $('ffCount').textContent = records.length === 0 ? '' :
      (filtered.length + ' formateur' + (filtered.length>1?'s':'') + (filtered.length!==records.length ? ' sur ' + records.length : ''));

    if(records.length === 0){
      grid.style.display='none';
      $('ffEmpty').style.display='block';
      $('ffEmpty').innerHTML = '<strong>Aucun formateur enregistré</strong>Ajoutez le premier CV pour démarrer le fichier.';
      return;
    }
    if(filtered.length === 0){
      grid.style.display='none';
      $('ffEmpty').style.display='block';
      $('ffEmpty').innerHTML = '<strong>Aucun résultat</strong>Essayez d\'autres critères de recherche.';
      return;
    }
    $('ffEmpty').style.display='none';
    grid.style.display='grid';
    grid.innerHTML = filtered.map(rec => {
      const code = deptCode(rec.departement);
      const color = tabColor(rec.region || rec.departement);
      const fullName = [rec.prenom, rec.nom].filter(Boolean).join(' ') || 'Sans nom';
      const locLine = [rec.ville, rec.departement].filter(Boolean).join(' · ');
      const initials = ((rec.prenom||'')[0]||'') + ((rec.nom||'')[0]||'');
      const cst = consentStatus(rec);
      const tagsHtml = (rec.specialite || cst.state !== 'ok') ? `
            <div class="ff-tags-row">
              ${rec.specialite ? `<span class="ff-tag">${esc(rec.specialite)}</span>` : ''}
              ${cst.state === 'soon' ? `<span class="ff-badge-soon">Consentement J-${cst.daysLeft}</span>` : ''}
              ${cst.state === 'expired' ? `<span class="ff-badge-expired">Consentement expiré</span>` : ''}
            </div>` : '';
      return `
        <div class="ff-card" tabindex="0" data-id="${esc(rec.id)}">
          <div class="ff-tab" style="background:${color};">${esc(code)}</div>
          <div class="ff-card-body">
            <div class="ff-card-top">
              <span class="ff-avatar-slot" data-avatar-id="${esc(rec.id)}">
                <div class="ff-avatar-fallback" style="background:${color};">${esc(initials.toUpperCase() || '?')}</div>
              </span>
              <p class="ff-card-name">${esc(fullName)}</p>
            </div>
            ${locLine ? `<p class="ff-card-loc"><svg viewBox="0 0 24 24" fill="none" stroke-width="2"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>${esc(locLine)}</p>` : ''}
            ${tagsHtml}
            <div class="ff-card-contact">
              ${rec.telephone ? `<span><svg viewBox="0 0 24 24" fill="none" stroke-width="2"><path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1.9.3 1.8.6 2.7a2 2 0 01-.4 2.1L8.1 9.7a16 16 0 006.2 6.2l1.2-1.2a2 2 0 012.1-.4c.9.3 1.8.5 2.7.6a2 2 0 011.7 2z"/></svg>${esc(rec.telephone)}</span>` : ''}
              ${rec.email ? `<span><svg viewBox="0 0 24 24" fill="none" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 7l10 6 10-6"/></svg>${esc(rec.email)}</span>` : ''}
            </div>
            ${rec.commentaire ? `<p class="ff-card-comment">${esc(rec.commentaire)}</p>` : ''}
          </div>
        </div>`;
    }).join('');

    grid.querySelectorAll('.ff-card').forEach(card => {
      const open = () => openEdit(card.dataset.id);
      card.addEventListener('click', open);
      card.addEventListener('keypress', e => { if(e.key==='Enter') open(); });
    });

    // Chargement paresseux des avatars
    filtered.forEach(rec => {
      if(!rec.hasAvatar) return;
      fetchPhoto(rec.id, 'avatar').then(dataUrl => {
        if(!dataUrl) return;
        const slot = grid.querySelector(`.ff-avatar-slot[data-avatar-id="${CSS.escape(rec.id)}"]`);
        if(slot) slot.innerHTML = `<img class="ff-avatar-img" src="${dataUrl}" alt="">`;
      });
    });
  }

  // ---- Modal nouveau CV / édition ----
  function showStep(step){
    $('ffStepChoose').style.display = step==='choose' ? 'block':'none';
    $('ffStepLoading').style.display = step==='loading' ? 'flex':'none';
    $('ffStepForm').style.display = step==='form' ? 'block':'none';
  }
  function openModal(){ $('ffOverlay').style.display='flex'; }
  function closeModal(){
    $('ffOverlay').style.display='none';
    pendingImage = null; pendingAvatar = null; editingId = null;
    $('ffFileInput').value=''; $('ffCameraInput').value='';
    $('ffErrorBox').style.display='none';
  }
  function renderAvatarPreview(){
    if(pendingAvatar){ $('ffAvatarThumb').src = pendingAvatar; $('ffAvatarRow').style.display = 'flex'; }
    else { $('ffAvatarRow').style.display = 'none'; }
  }
  $('ffRemoveAvatar').addEventListener('click', () => { pendingAvatar = null; renderAvatarPreview(); });

  function openNew(){
    editingId = null; pendingImage = null; pendingAvatar = null;
    $('ffModalTitle').textContent = 'Nouveau CV';
    $('ffDelete').style.display='none';
    clearForm();
    $('ffAvatarRow').style.display = 'none';
    $('ffConsentBox').style.display = 'none';
    showStep('choose');
    openModal();
  }

  async function openEdit(id){
    const rec = records.find(r => r.id === id);
    if(!rec) return;
    editingId = id;
    $('ffModalTitle').textContent = 'Fiche formateur';
    fillForm(rec);
    $('ffDelete').style.display='inline';
    $('ffThumbRow').style.display='none';
    $('ffAvatarRow').style.display='none';
    pendingImage = null; pendingAvatar = null;
    renderConsentBox(rec);
    showStep('form');
    openModal();

    if(rec.hasPhoto){
      const doc = await fetchPhoto(id, 'doc');
      if(doc){ pendingImage = doc; $('ffThumb').src = doc; $('ffThumbRow').style.display = 'flex'; }
    }
    if(rec.hasAvatar){
      const av = await fetchPhoto(id, 'avatar');
      if(av){ pendingAvatar = av; renderAvatarPreview(); }
    }
  }

  function clearForm(){
    ['ffNom','ffPrenom','ffTel','ffEmail','ffVille','ffDept','ffRegion','ffSpecialite','ffCommentaire'].forEach(id => $(id).value='');
    $('ffThumbRow').style.display='none';
  }
  function fillForm(rec){
    $('ffNom').value = rec.nom||'';
    $('ffPrenom').value = rec.prenom||'';
    $('ffTel').value = rec.telephone||'';
    $('ffEmail').value = rec.email||'';
    $('ffVille').value = rec.ville||'';
    $('ffDept').value = rec.departement||'';
    $('ffRegion').value = rec.region||'';
    $('ffSpecialite').value = rec.specialite||'';
    $('ffCommentaire').value = rec.commentaire||'';
  }

  function fileToDataUrl(file){
    return new Promise((resolve,reject)=>{
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error('Lecture du fichier impossible'));
      r.readAsDataURL(file);
    });
  }
  function resizeImage(dataUrl, maxWidth, quality){
    maxWidth = maxWidth || 1100; quality = quality || 0.75;
    return new Promise((resolve,reject)=>{
      const img = new Image();
      img.onload = () => {
        let w = img.width, h = img.height;
        if(w > maxWidth){ h = Math.round(h * maxWidth / w); w = maxWidth; }
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Image illisible'));
      img.src = dataUrl;
    });
  }
  async function pdfFirstPageToImage(file){
    if(!window.pdfjsLib) throw new Error('pdf.js indisponible');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({data: buf}).promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({scale: 2});
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width; canvas.height = viewport.height;
    await page.render({canvasContext: canvas.getContext('2d'), viewport}).promise;
    return canvas.toDataURL('image/jpeg', 0.85);
  }

  function normalizeBBox(zone){
    if(!zone || typeof zone !== 'object') return null;
    const get = (keys) => {
      for(const k of keys){ if(zone[k] !== undefined && zone[k] !== null && zone[k] !== '') return Number(zone[k]); }
      return undefined;
    };
    const xMin = get(['xMin','xmin','x_min','x0','left']);
    const yMin = get(['yMin','ymin','y_min','y0','top']);
    const xMax = get(['xMax','xmax','x_max','x1','right']);
    const yMax = get(['yMax','ymax','y_max','y1','bottom']);
    const vals = [xMin,yMin,xMax,yMax];
    if(vals.some(v => v === undefined || Number.isNaN(v))) return null;
    if(xMax <= xMin || yMax <= yMin) return null;
    return {xMin, yMin, xMax, yMax};
  }
  function truthy(v){
    return v === true || v === 'true' || v === 'True' || v === 'oui' || v === 'Oui' || v === 1 || v === '1';
  }
  function cropAvatar(dataUrl, bbox){
    return new Promise((resolve) => {
      try{
        const img = new Image();
        img.onload = () => {
          const w = img.width, h = img.height;
          let x0 = Math.max(0, Math.min(1, bbox.xMin)) * w;
          let y0 = Math.max(0, Math.min(1, bbox.yMin)) * h;
          let x1 = Math.max(0, Math.min(1, bbox.xMax)) * w;
          let y1 = Math.max(0, Math.min(1, bbox.yMax)) * h;
          let bw = x1 - x0, bh = y1 - y0;
          if(bw <= 4 || bh <= 4){ resolve(null); return; }
          const padX = bw * 0.08, padY = bh * 0.08;
          x0 = Math.max(0, x0 - padX); y0 = Math.max(0, y0 - padY);
          bw = Math.min(w - x0, bw + padX*2); bh = Math.min(h - y0, bh + padY*2);
          const side = Math.min(bw, bh);
          const cx = x0 + bw/2, cy = y0 + bh/2;
          const sx = Math.max(0, cx - side/2), sy = Math.max(0, cy - side/2);
          const size = 220;
          const canvas = document.createElement('canvas');
          canvas.width = size; canvas.height = size;
          canvas.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, size, size);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        };
        img.onerror = () => resolve(null);
        img.src = dataUrl;
      }catch(e){ resolve(null); }
    });
  }

  async function extractFields(dataUrl){
    const res = await fetch('/api/extract', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      credentials: 'include',
      body: JSON.stringify({image: dataUrl})
    });
    if(res.status === 401){ location.reload(); throw new Error('Session expirée'); }
    const data = await res.json();
    if(!res.ok) throw new Error(data.error || 'Échec de l\'extraction.');
    return data;
  }

  async function handleFile(file){
    if(!file) return;
    showStep('loading');
    $('ffLoadingText').textContent = 'Lecture du document…';
    try{
      let imageDataUrl;
      if(file.type === 'application/pdf'){
        imageDataUrl = await pdfFirstPageToImage(file);
      } else {
        imageDataUrl = await fileToDataUrl(file);
      }
      const resized = await resizeImage(imageDataUrl);
      pendingImage = resized;
      pendingAvatar = null;
      $('ffLoadingText').textContent = 'Analyse du CV et extraction des informations…';
      const extracted = await extractFields(resized);
      console.log('[Fichier Formateurs] Extraction reçue :', extracted);
      const zone = normalizeBBox(extracted.photo_zone);
      if(truthy(extracted.a_une_photo) && zone){
        pendingAvatar = await cropAvatar(resized, zone);
      }
      clearForm();
      fillForm(extracted);
      $('ffThumb').src = resized;
      $('ffThumbRow').style.display = 'flex';
      renderAvatarPreview();
      $('ffErrorBox').style.display = 'none';
      showStep('form');
    }catch(err){
      console.error(err);
      clearForm();
      showStep('form');
      $('ffErrorBox').style.display = 'block';
      $('ffErrorBox').textContent = "Impossible d'analyser automatiquement ce fichier (" + err.message + "). Vous pouvez renseigner la fiche manuellement ci-dessous.";
    }
  }

  async function saveCurrent(){
    const existing = editingId ? records.find(r => r.id === editingId) : null;
    const rec = {
      id: editingId || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())+Math.random()),
      nom: $('ffNom').value.trim(),
      prenom: $('ffPrenom').value.trim(),
      telephone: $('ffTel').value.trim(),
      email: $('ffEmail').value.trim(),
      ville: $('ffVille').value.trim(),
      departement: $('ffDept').value.trim(),
      region: $('ffRegion').value.trim(),
      specialite: $('ffSpecialite').value.trim(),
      commentaire: $('ffCommentaire').value.trim(),
      photo: pendingImage,
      avatar: pendingAvatar,
      createdAt: existing ? (existing.createdAt || Date.now()) : Date.now(),
      consentDate: existing ? (existing.consentDate || existing.createdAt || Date.now()) : Date.now()
    };
    $('ffSave').disabled = true;
    const ok = await saveRecord(rec);
    $('ffSave').disabled = false;
    if(!ok) return;
    delete avatarCache[rec.id + ':doc'];
    delete avatarCache[rec.id + ':avatar'];
    await loadRecords();
    closeModal();
  }

  async function deleteCurrent(){
    if(!editingId) return;
    if(!(await showConfirm('Supprimer définitivement cette fiche ? Cette action est irréversible pour toutes les personnes utilisant ce fichier.'))) return;
    const ok = await deleteRecord(editingId);
    if(!ok) return;
    await loadRecords();
    closeModal();
  }

  // ---- Câblage des événements ----
  $('ffOpenNew').addEventListener('click', openNew);
  $('ffClose').addEventListener('click', closeModal);
  $('ffCancel').addEventListener('click', closeModal);
  $('ffOverlay').addEventListener('click', (e) => { if(e.target.id==='ffOverlay') closeModal(); });
  $('ffPickImport').addEventListener('click', () => $('ffFileInput').click());
  $('ffPickCamera').addEventListener('click', () => $('ffCameraInput').click());
  $('ffFileInput').addEventListener('change', e => handleFile(e.target.files[0]));
  $('ffCameraInput').addEventListener('change', e => handleFile(e.target.files[0]));
  $('ffSave').addEventListener('click', saveCurrent);
  $('ffDelete').addEventListener('click', deleteCurrent);
  $('ffSearchText').addEventListener('input', render);
  $('ffSearchLoc').addEventListener('input', render);
  $('ffSearchSpec').addEventListener('input', render);
  $('ffFilterConsent').addEventListener('change', render);
  $('ffResetFilters').addEventListener('click', () => {
    $('ffSearchText').value=''; $('ffSearchLoc').value=''; $('ffSearchSpec').value='';
    render();
  });
  $('ffConsentRenewBtn').addEventListener('click', async () => {
    if(!editingId) return;
    const rec = records.find(r => r.id === editingId);
    if(!rec) return;
    rec.consentDate = Date.now();
    await saveRecord(rec);
    renderConsentBox(rec);
    render();
  });

})();
