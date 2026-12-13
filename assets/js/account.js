/* Medlab Enterprises — customer account page
   Firebase Authentication (email + password) signs customers in; Firestore
   keeps each customer's details and quote requests under users/{uid}.
   firebase/firestore.rules is what actually protects the data: every
   customer can read and write only their own documents.

   Firebase loads only on this page, and only once firebase-config.js holds a
   project. For local testing against the Firebase emulators, open
   http://localhost:8000/account.html?emulator (see README).               */

import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.5.0/';
const ACCOUNT_KEY = 'medlab-account';
const ENQUIRY_EMAIL = 'cimimedlab@gmail.com';

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));

const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const useEmulator = local && new URLSearchParams(location.search).has('emulator');
const config = useEmulator && !firebaseConfig.apiKey
  ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-medlab' }
  : firebaseConfig;

/* ---------- views ------------------------------------------------------- */
function showView(name) {
  $$('[data-view]').forEach((v) => { v.hidden = v.dataset.view !== name; });
}

function setMsg(scope, text, kind = 'error') {
  const el = scope.matches('.form-msg') ? scope : $('.form-msg', scope);
  if (!el) return;
  el.textContent = text || '';
  el.dataset.kind = kind;
}

async function busy(button, text, work) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = text;
  try { return await work(); } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

function headerLabels(signedIn) {
  $$('[data-account-label]').forEach((l) => { l.textContent = signedIn ? 'My account' : 'Sign in'; });
}

/* Readable messages for the Firebase errors a customer can actually hit */
function explain(err) {
  const code = (err && err.code) || '';
  const map = {
    'auth/invalid-credential': 'That email and password do not match. Check both, or reset your password.',
    'auth/wrong-password': 'That email and password do not match. Check both, or reset your password.',
    'auth/user-not-found': 'That email and password do not match. Check both, or reset your password.',
    'auth/invalid-email': 'Enter a full email address, like name@hospital.in.',
    'auth/missing-password': 'Enter your password.',
    'auth/email-already-in-use': 'An account already uses this email. Sign in instead, or reset the password.',
    'auth/weak-password': 'Use at least 8 characters for the password.',
    'auth/too-many-requests': 'Too many attempts from this device. Wait a few minutes, or reset your password.',
    'auth/network-request-failed': 'No connection to the server. Check your internet and try again.',
    'auth/user-disabled': 'This account has been switched off. Call 99465 09400.',
    'permission-denied': 'The request was refused. Confirm your email address first, then try again.',
    'unavailable': 'No connection to the server. Check your internet and try again.',
  };
  return map[code] || 'Something went wrong (' + (code || 'unknown error') + '). Try again, or call 99465 09400.';
}

/* ---------- signed-out tabs ---------------------------------------------- */
function showPanel(name) {
  $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== name; });
  const tabs = $('.auth-tabs');
  tabs.hidden = name === 'reset';
  $$('[data-tab]').forEach((t) => {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  });
}

function wireTabs() {
  const tabs = $$('[data-tab]');
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => showPanel(tab.dataset.tab));
    tab.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      showPanel(next.dataset.tab);
      next.focus();
    });
  });
  $('[data-show-reset]').addEventListener('click', () => {
    $('#rs-email').value = $('#si-email').value;
    showPanel('reset');
    $('#rs-email').focus();
  });
  $('[data-show-signin]').addEventListener('click', () => { showPanel('signin'); $('#si-email').focus(); });
}

/* Browser validation messages, shown in our own message line */
function checkForm(form) {
  const bad = $$('input, select, textarea', form).find((f) => !f.checkValidity());
  if (!bad) return true;
  const label = form.querySelector('label[for="' + bad.id + '"]');
  const name = label ? label.textContent.trim() : 'This field';
  let text = name + ': ' + bad.validationMessage;
  if (bad.validity.valueMissing) text = name + ' is needed.';
  if (bad.validity.tooShort) text = name + ' needs at least ' + bad.minLength + ' characters.';
  if (bad.validity.typeMismatch && bad.type === 'email') text = 'Enter a full email address, like name@hospital.in.';
  setMsg(form, text);
  bad.focus();
  return false;
}

const val = (form, name) => (new FormData(form).get(name) || '').toString().trim();

function setSelect(select, value) {
  if (!value) { select.value = ''; return; }
  if (![...select.options].some((o) => o.value === value)) select.add(new Option(value, value));
  select.value = value;
}

function formatDate(ts) {
  const d = ts && typeof ts.toDate === 'function' ? ts.toDate() : null;
  if (!d) return 'Just now';
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const STATUS = { received: 'Received', quoted: 'Quoted', closed: 'Closed' };

/* ---------- main ------------------------------------------------------- */
async function main() {
  wireTabs();

  if (!config.apiKey) {
    showView('auth');
    $('[data-unconfigured]').hidden = false;
    $('[data-auth-ui]').hidden = true;
    return;
  }

  const [{ initializeApp }, A, F] = await Promise.all([
    import(SDK + 'firebase-app.js'),
    import(SDK + 'firebase-auth.js'),
    import(SDK + 'firebase-firestore-lite.js'),
  ]);

  const app = initializeApp(config);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);
  if (useEmulator) {
    A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    F.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }

  const returnUrl = { url: location.origin + location.pathname };
  const userDoc = (uid) => F.doc(db, 'users', uid);
  const quotesCol = (uid) => F.collection(db, 'users', uid, 'quotes');

  let profile = null;     // users/{uid} data, or null when it does not exist yet
  let signingUp = null;   // the sign-up promise, so the dashboard waits for the profile

  /* ----- sign in ----- */
  $('[data-panel="signin"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    setMsg(form, '');
    if (!checkForm(form)) return;
    await busy($('button[type="submit"]', form), 'Signing in…', async () => {
      try {
        await A.signInWithEmailAndPassword(auth, val(form, 'email'), new FormData(form).get('password'));
        form.reset();
      } catch (err) { setMsg(form, explain(err)); }
    });
  });

  /* ----- create account ----- */
  $('[data-panel="signup"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    setMsg(form, '');
    if (!checkForm(form)) return;
    const details = {
      name: val(form, 'name'),
      phone: val(form, 'phone'),
      org: val(form, 'org'),
      district: val(form, 'district'),
    };
    await busy($('button[type="submit"]', form), 'Creating account…', async () => {
      signingUp = (async () => {
        const cred = await A.createUserWithEmailAndPassword(auth, val(form, 'email'), new FormData(form).get('password'));
        await A.updateProfile(cred.user, { displayName: details.name });
        await F.setDoc(userDoc(cred.user.uid), {
          ...details,
          email: cred.user.email,
          createdAt: F.serverTimestamp(),
          updatedAt: F.serverTimestamp(),
        });
        await A.sendEmailVerification(cred.user, returnUrl);
      })();
      try {
        await signingUp;
        form.reset();
      } catch (err) {
        setMsg(form, explain(err));
      } finally {
        signingUp = null;
      }
    });
  });

  /* ----- reset password ----- */
  $('[data-panel="reset"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    setMsg(form, '');
    if (!checkForm(form)) return;
    await busy($('button[type="submit"]', form), 'Sending…', async () => {
      try {
        await A.sendPasswordResetEmail(auth, val(form, 'email'), returnUrl);
        setMsg(form, 'If an account uses that email, a reset link is on its way. Check your inbox and spam folder.', 'ok');
      } catch (err) { setMsg(form, explain(err)); }
    });
  });

  /* ----- signed in ----- */
  $('[data-signout]').addEventListener('click', () => A.signOut(auth));

  const verifyBox = $('[data-verify]');
  const quoteFields = $('[data-quote-fields]');

  function renderVerified(user) {
    verifyBox.hidden = user.emailVerified;
    quoteFields.disabled = !user.emailVerified;
    $('[data-verify-email]').textContent = user.email;
  }

  $('[data-verify-check]').addEventListener('click', async (e) => {
    const user = auth.currentUser;
    setMsg(verifyBox, '');
    await busy(e.currentTarget, 'Checking…', async () => {
      try {
        await user.reload();
        if (user.emailVerified) {
          await user.getIdToken(true);   // new token carries email_verified for the database rules
          renderVerified(user);
        } else {
          setMsg(verifyBox, 'Not confirmed yet. Open the link in the email from Medlab, then press this again.');
        }
      } catch (err) { setMsg(verifyBox, explain(err)); }
    });
  });

  $('[data-verify-resend]').addEventListener('click', async (e) => {
    setMsg(verifyBox, '');
    await busy(e.currentTarget, 'Sending…', async () => {
      try {
        await A.sendEmailVerification(auth.currentUser, returnUrl);
        setMsg(verifyBox, 'Sent. Check your inbox and spam folder for an email from Medlab.', 'ok');
      } catch (err) { setMsg(verifyBox, explain(err)); }
    });
  });

  function renderProfile(user) {
    const name = (profile && profile.name) || user.displayName || '';
    $('[data-dash-email]').textContent = 'Signed in as ' + user.email;
    $('[data-dash-hello]').textContent = name ? 'Hello, ' + name.split(' ')[0] + '.' : 'Hello.';
    const where = [profile && profile.org, profile && profile.district].filter(Boolean).join(', ');
    const orgLine = $('[data-dash-org]');
    orgLine.textContent = where;
    orgLine.hidden = !where;

    const pf = $('[data-profile-form]');
    pf.elements.name.value = name;
    pf.elements.phone.value = (profile && profile.phone) || '';
    pf.elements.org.value = (profile && profile.org) || '';
    setSelect(pf.elements.district, (profile && profile.district) || '');
    setSelect($('#q-district'), (profile && profile.district) || '');
  }

  async function loadQuotes(user) {
    const list = $('[data-quotes]');
    const msg = $('[data-quotes-msg]');
    setMsg(msg, '');
    try {
      const snap = await F.getDocs(F.query(quotesCol(user.uid), F.orderBy('createdAt', 'desc'), F.limit(50)));
      list.replaceChildren(...snap.docs.map((d) => {
        const q = d.data();
        const li = document.createElement('li');
        li.className = 'quote-item';
        const top = document.createElement('div');
        top.className = 'quote-top';
        const title = document.createElement('b');
        title.textContent = q.category || 'General enquiry';
        const status = document.createElement('span');
        const key = STATUS[q.status] ? q.status : 'received';
        status.className = 'status status--' + key;
        status.textContent = STATUS[key];
        top.append(title, status);
        const time = document.createElement('time');
        const date = q.createdAt && q.createdAt.toDate ? q.createdAt.toDate() : null;
        if (date) time.dateTime = date.toISOString();
        time.textContent = formatDate(q.createdAt);
        const text = document.createElement('p');
        text.textContent = q.message || '';
        li.append(top, time, text);
        return li;
      }));
      $('[data-quotes-empty]').hidden = snap.size > 0;
    } catch (err) {
      setMsg(msg, explain(err));
    }
  }

  /* ----- quote request ----- */
  $('[data-quote-form]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const user = auth.currentUser;
    setMsg(form, '');
    if (!checkForm(form)) return;
    const request = {
      category: val(form, 'category'),
      district: val(form, 'district'),
      message: val(form, 'message'),
    };
    await busy($('button[type="submit"]', form), 'Sending…', async () => {
      try {
        await F.addDoc(quotesCol(user.uid), { ...request, status: 'received', createdAt: F.serverTimestamp() });
      } catch (err) { setMsg(form, explain(err)); return; }

      form.elements.message.value = '';
      setMsg(form, 'Saved to your requests. Your email app is opening so it reaches Medlab; if it does not, call 99465 09400.', 'ok');
      loadQuotes(user);

      const p = profile || {};
      const lines = [
        'Name        : ' + (p.name || user.displayName || ''),
        'Organisation: ' + (p.org || '—'),
        'District    : ' + (request.district || '—'),
        'Phone       : ' + (p.phone || '—'),
        'Email       : ' + user.email,
        'Interest    : ' + (request.category || '—'),
        '',
        'Requirement:',
        request.message,
        '',
        '— Sent from a Medlab customer account',
      ];
      const subject = 'Quote request — ' + (request.category || 'General') + ' — ' + (p.org || p.name || user.email);
      location.href = 'mailto:' + ENQUIRY_EMAIL + '?subject=' + encodeURIComponent(subject) +
        '&body=' + encodeURIComponent(lines.join('\n'));
    });
  });

  /* ----- your details ----- */
  $('[data-profile-form]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const user = auth.currentUser;
    setMsg(form, '');
    if (!checkForm(form)) return;
    const details = {
      name: val(form, 'name'),
      phone: val(form, 'phone'),
      org: val(form, 'org'),
      district: val(form, 'district'),
      email: user.email,
      updatedAt: F.serverTimestamp(),
    };
    await busy($('button[type="submit"]', form), 'Saving…', async () => {
      try {
        if (profile) {
          await F.setDoc(userDoc(user.uid), details, { merge: true });
        } else {
          await F.setDoc(userDoc(user.uid), { ...details, createdAt: F.serverTimestamp() });
        }
        if (details.name !== user.displayName) await A.updateProfile(user, { displayName: details.name });
        profile = { ...(profile || {}), ...details };
        try { localStorage.setItem(ACCOUNT_KEY, details.name.split(' ')[0] || 'yes'); } catch (_) { /* ignore */ }
        renderProfile(user);
        setMsg(form, 'Details saved.', 'ok');
      } catch (err) { setMsg(form, explain(err)); }
    });
  });

  /* ----- auth state ----- */
  A.onAuthStateChanged(auth, async (user) => {
    if (signingUp) { try { await signingUp; } catch (_) { /* message already shown */ } }
    user = auth.currentUser;

    if (!user) {
      profile = null;
      try { localStorage.removeItem(ACCOUNT_KEY); } catch (_) { /* ignore */ }
      headerLabels(false);
      $('[data-quotes]').replaceChildren();
      showPanel('signin');
      showView('auth');
      return;
    }

    // A customer who confirmed by email on another tab comes back with a stale token
    if (!user.emailVerified) {
      try {
        await user.reload();
        if (user.emailVerified) await user.getIdToken(true);
      } catch (_) { /* offline: keep what we have */ }
    }

    try {
      const snap = await F.getDoc(userDoc(user.uid));
      profile = snap.exists() ? snap.data() : null;
    } catch (_) {
      profile = null;
    }

    const first = ((profile && profile.name) || user.displayName || '').split(' ')[0];
    try { localStorage.setItem(ACCOUNT_KEY, first || 'yes'); } catch (_) { /* ignore */ }
    headerLabels(true);
    renderProfile(user);
    renderVerified(user);
    showView('dash');
    loadQuotes(user);
  });
}

main().catch((err) => {
  console.error(err);
  showView('auth');
  const note = $('[data-unconfigured]');
  note.hidden = false;
  note.textContent = 'Customer accounts could not load (' + (err.code || err.message) + '). Check your connection, or call 99465 09400.';
  $('[data-auth-ui]').hidden = true;
});
