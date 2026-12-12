/*
 * Vehicle Expenses: connection to the Google Apps Script back end.
 * It provides google.script.run, so the page code is the same as inside Apps Script.
 * Every call is a POST of plain text to your web app address, carrying your secret access code.
 */
(function () {
  'use strict';
  var CFG = 'vx.cfg', DATA = 'vx.data';

  function cfg() {
    try { var c = JSON.parse(localStorage.getItem(CFG) || 'null'); return c && c.u && c.t ? c : null; } catch (e) { return null; }
  }
  function b64d(s) {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return decodeURIComponent(escape(atob(s)));
  }
  /* accepts the whole setup link or just the code after #setup= */
  function parseSetup(text) {
    var t = String(text || '').trim(), i = t.indexOf('#setup=');
    if (i >= 0) t = t.slice(i + 7);
    t = t.replace(/\s+/g, '');
    var o;
    try { o = JSON.parse(b64d(t)); } catch (e) { return null; }
    if (!o || typeof o.u !== 'string' || typeof o.t !== 'string') return null;
    if (o.u.indexOf('https://script.google.com/') !== 0 || o.t.length < 20) return null;
    return { u: o.u, t: o.t };
  }

  function rpc(fn, args, c) {
    c = c || cfg();
    if (!c) return Promise.reject(new Error('NOT_CONFIGURED'));
    return fetch(c.u, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // a "simple" request: no browser pre-check is needed
      body: JSON.stringify({ t: c.t, fn: fn, args: args || [] }),
      redirect: 'follow'
    }).then(function (res) { return res.text(); }).then(function (txt) {
      var j;
      try { j = JSON.parse(txt); } catch (e) {
        throw new Error('The server sent an unexpected reply. Check that the web app is deployed for "Anyone" and that its address ends in /exec.');
      }
      if (!j.ok) {
        var err = new Error(j.error === 'AUTH' ? 'The access code was rejected.' : (j.error || 'The server reported an error.'));
        err.auth = j.error === 'AUTH';
        throw err;
      }
      return j.result;
    });
  }

  function cachedData() {
    try { return JSON.parse(localStorage.getItem(DATA) || 'null'); } catch (e) { return null; }
  }

  function run(fn, args) {
    return rpc(fn, args).then(function (r) {
      if (fn === 'getData') { try { localStorage.setItem(DATA, JSON.stringify(r)); } catch (e) { /* storage full: not essential */ } }
      return r;
    }, function (e) {
      if (e && e.auth) { showSetup('The access code was rejected. Connect this device again.'); throw e; }
      if (e && e.message === 'NOT_CONFIGURED') { showSetup(''); throw new Error('This device is not connected yet.'); }
      var offline = (e && e.name === 'TypeError') || (typeof navigator !== 'undefined' && navigator.onLine === false);
      if (offline) {
        if (fn === 'getData') {
          var saved = cachedData();
          if (saved) {
            setTimeout(function () { if (window.toast) window.toast('Offline: showing the last saved data.', true); }, 500);
            return saved;
          }
        }
        throw new Error('No internet connection. Try again when you are online.');
      }
      throw e;
    });
  }

  function runner(ok, bad) {
    return new Proxy({}, {
      get: function (_, name) {
        if (name === 'then') return undefined;
        if (name === 'withSuccessHandler') return function (f) { return runner(f, bad); };
        if (name === 'withFailureHandler') return function (f) { return runner(ok, f); };
        return function () {
          var args = Array.prototype.slice.call(arguments);
          run(String(name), args).then(function (r) { if (ok) ok(r); }, function (e) { if (bad) bad(e); else if (window.console) console.error(e); });
        };
      }
    });
  }

  window.google = window.google || {};
  window.google.script = { run: runner(null, null) };
  window.__vx = { parseSetup: parseSetup, rpc: rpc, cfg: cfg };

  function reload() { if (window.__vxReload) window.__vxReload(); else location.reload(); }

  function connect(code, setMsg, done) {
    var c = parseSetup(code);
    if (!c) { setMsg('That does not look like a setup link or code.'); return; }
    setMsg('Connecting…');
    rpc('ping', [], c).then(function () {
      localStorage.setItem(CFG, JSON.stringify(c));
      if (done) done(); else reload();
    }, function (e) {
      if (e && e.auth) setMsg('The access code was rejected. Run makeApiToken and pwaSetupLink in Apps Script again.');
      else if (e && e.name === 'TypeError') setMsg('Could not reach the server. Check your connection and that the web app is deployed for "Anyone".');
      else setMsg(String((e && e.message) || e));
    });
  }

  function onReady(f) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', f); else f(); }

  function showSetup(msg) {
    onReady(function () {
      var m = document.getElementById('vxMsg');
      if (document.getElementById('vxSetup')) { if (m) m.textContent = msg || ''; return; }
      var d = document.createElement('div');
      d.id = 'vxSetup';
      d.style.cssText = 'position:fixed;inset:0;z-index:100;background:#f3f5f8;display:flex;align-items:center;justify-content:center;padding:20px;font:15px/1.45 Inter,system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0f1b2d';
      d.innerHTML = '<div style="max-width:430px;width:100%;background:#fff;border:1px solid #e3e7ee;border-radius:14px;padding:20px;box-shadow:0 1px 3px rgba(16,24,40,.08)">' +
        '<div style="font-size:20px;font-weight:700;margin-bottom:6px">Connect this device</div>' +
        '<div style="color:#667085;margin-bottom:12px">Open the setup link from Apps Script on this device. Or paste the setup link or setup code here.</div>' +
        '<textarea id="vxCode" rows="4" aria-label="Setup link or code" style="width:100%;box-sizing:border-box;font:inherit;font-size:14px;padding:10px;border:1px solid #cfd6e0;border-radius:10px"></textarea>' +
        '<div id="vxMsg" style="min-height:20px;margin:8px 0;color:#c2362b;font-size:14px"></div>' +
        '<button id="vxGo" type="button" style="width:100%;height:48px;border:0;border-radius:12px;background:#0f3d5e;color:#fff;font:600 16px inherit;cursor:pointer">Connect</button>' +
        '<div style="color:#667085;font-size:12.5px;margin-top:12px">Made by running pwaSetupLink in the Apps Script editor. The code is a secret: it is kept only on this device.</div></div>';
      document.body.appendChild(d);
      document.getElementById('vxMsg').textContent = msg || '';
      document.getElementById('vxGo').addEventListener('click', function () {
        connect(document.getElementById('vxCode').value, function (t) { document.getElementById('vxMsg').textContent = t; });
      });
    });
  }

  /* a setup link (…/#setup=code) connects the device by itself, then the code is removed from the address bar */
  if (location.hash.indexOf('#setup=') === 0) {
    var link = location.hash;
    connect(link, function (t) { if (t !== 'Connecting…') showSetup(t); }, function () {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* not essential */ }
      reload();
    });
  } else if (!cfg()) {
    showSetup('');
  }

  /* "Disconnect this device" next to the version at the bottom of the page */
  onReady(function () {
    var v = document.getElementById('ver');
    if (!v || !cfg()) return;
    var a = document.createElement('a');
    a.href = '#'; a.textContent = 'Disconnect this device';
    a.style.cssText = 'color:#0f3d5e;font-weight:600;text-decoration:none';
    a.addEventListener('click', function (e) {
      e.preventDefault();
      if (confirm('Disconnect this device? Your data stays in your Google Sheet. You will need the setup link to connect again.')) {
        localStorage.removeItem(CFG); localStorage.removeItem(DATA); reload();
      }
    });
    v.appendChild(document.createTextNode(' · ')); v.appendChild(a);
  });
})();
