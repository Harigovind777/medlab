/* Medlab Enterprises — site behaviour
   Kept deliberately small: theme, nav toggle, account link, scroll reveal,
   enquiry form handoff. */
(function () {
  'use strict';

  /* --- Light / dark theme ------------------------------------------------
     The inline script in <head> picks the theme before first paint (saved
     choice, else the device setting). This wires up the header toggle and
     keeps following the device until the visitor picks a theme themselves. */
  var root = document.documentElement;
  var THEME_KEY = 'medlab-theme';
  var darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var toggles = document.querySelectorAll('[data-theme-toggle]');

  function savedTheme() {
    try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; }
  }

  function applyTheme(theme) {
    root.setAttribute('data-theme', theme);
    var label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    Array.prototype.forEach.call(toggles, function (btn) {
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
    });
  }

  applyTheme(root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');

  Array.prototype.forEach.call(toggles, function (btn) {
    btn.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      // switch every colour in the same frame instead of fading each one separately
      root.classList.add('theme-switching');
      applyTheme(next);
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { root.classList.remove('theme-switching'); });
      });
      try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* private mode: still switches */ }
    });
  });

  if (darkQuery) {
    var follow = function (e) {
      var s = savedTheme();
      if (s !== 'light' && s !== 'dark') applyTheme(e.matches ? 'dark' : 'light');
    };
    if (darkQuery.addEventListener) darkQuery.addEventListener('change', follow);
    else if (darkQuery.addListener) darkQuery.addListener(follow);
  }

  /* --- Account link -------------------------------------------------------
     The account page records who is signed in, so every page can say
     "My account" without loading Firebase. A stale hint only changes a label:
     the account page itself always checks with Firebase. */
  var accountName = null;
  try { accountName = localStorage.getItem('medlab-account'); } catch (e) { /* ignore */ }
  var onAccountPage = /(^|\/)account\.html$/.test(location.pathname);
  Array.prototype.forEach.call(document.querySelectorAll('[data-account-link]'), function (link) {
    var label = link.querySelector('[data-account-label]');
    if (label && accountName) label.textContent = 'My account';
    if (onAccountPage) link.setAttribute('aria-current', 'page');
  });

  /* --- Mobile navigation ------------------------------------------------ */
  var burger = document.querySelector('.burger');
  var mobileNav = document.querySelector('.mobile-nav');

  if (burger && mobileNav) {
    burger.addEventListener('click', function () {
      var open = burger.getAttribute('aria-expanded') === 'true';
      burger.setAttribute('aria-expanded', String(!open));
      mobileNav.classList.toggle('is-open', !open);
    });

    mobileNav.addEventListener('click', function (e) {
      if (e.target.closest('a')) {
        burger.setAttribute('aria-expanded', 'false');
        mobileNav.classList.remove('is-open');
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && mobileNav.classList.contains('is-open')) {
        burger.setAttribute('aria-expanded', 'false');
        mobileNav.classList.remove('is-open');
        burger.focus();
      }
    });
  }

  /* --- Scroll reveal ---------------------------------------------------- */
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var targets = document.querySelectorAll('.reveal');

  if (reduced || !('IntersectionObserver' in window)) {
    targets.forEach(function (el) { el.classList.add('is-in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        var delay = parseInt(el.dataset.delay || '0', 10);
        setTimeout(function () { el.classList.add('is-in'); }, delay);
        io.unobserve(el);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -60px 0px' });

    targets.forEach(function (el) { io.observe(el); });
  }

  /* --- Enquiry form ------------------------------------------------------
     No backend is wired up. The form composes a formatted email and hands it
     to the visitor's mail client, so enquiries reach Medlab from day one.
     Replace with a real endpoint (Formspree, Google Forms, PHP) when hosting
     is chosen — see README.                                                */
  var form = document.querySelector('[data-enquiry-form]');

  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();

      var data = new FormData(form);
      var get = function (k) { return (data.get(k) || '').toString().trim(); };

      var lines = [
        'Name        : ' + get('name'),
        'Organisation: ' + (get('org') || '—'),
        'District    : ' + (get('district') || '—'),
        'Phone       : ' + get('phone'),
        'Email       : ' + (get('email') || '—'),
        'Interest    : ' + (get('category') || '—'),
        '',
        'Requirement:',
        get('message') || '—',
        '',
        '— Sent from the Medlab Enterprises website'
      ];

      var subject = 'Product enquiry — ' + (get('category') || 'General') +
                    ' — ' + (get('org') || get('name'));

      window.location.href =
        'mailto:' + form.dataset.enquiryForm +
        '?subject=' + encodeURIComponent(subject) +
        '&body=' + encodeURIComponent(lines.join('\n'));

      var note = form.querySelector('.form-note');
      if (note) {
        note.textContent = 'Opening your email app. If nothing happens, call 99465 09400 directly.';
        note.style.color = 'var(--alert)';
      }
    });
  }

  /* --- Footer year ------------------------------------------------------ */
  var year = document.querySelector('[data-year]');
  if (year) year.textContent = new Date().getFullYear();
})();
