import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import worker from '../src/worker.js';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const loader = source('public/analytics.js');
const tag = source('public/analytics-frame/tag.js');
const frameHtml = source('public/analytics-frame/index.html');
const key = 'montaza-analytics-consent';
const veto = key + '-session-denied';
const tagId = 'G-HXM22WWPKP';
const origin = 'https://montazapalace.com';

function storage(entries) {
  const items = new Map(entries);
  return {
    getItem: name => items.get(name) ?? null,
    setItem: (name, value) => items.set(name, value),
    removeItem: name => items.delete(name)
  };
}

function tab(localStorage = storage(), { lang = 'en', sessionStorage = storage() } = {}) {
  const listeners = new Map();
  const controls = new Map();
  const frames = [];
  const status = { textContent: '' };
  const path = lang === 'en' ? '/en/cookies/' : '/cookies/';
  const window = {
    localStorage, sessionStorage, crypto: { randomUUID }, location: { href: origin + path + '#settings' },
    addEventListener: (event, callback) => listeners.set(event, callback)
  };
  const document = {
    title: 'Settings',
    referrer: origin + '/gardens/',
    documentElement: { lang },
    getElementById: id => id === 'status' ? status : {
      addEventListener: (event, callback) => {
        assert.equal(event, 'click');
        controls.set(id, callback);
      }
    },
    body: { appendChild: frame => frames.push(frame) },
    createElement: type => {
      assert.equal(type, 'iframe');
      const contentWindow = { parent: window };
      const scripts = [];
      runInNewContext(tag, {
        window: contentWindow,
        document: {
          createElement: type => {
            assert.equal(type, 'script');
            return { remove() { this.removed = true; } };
          },
          head: { appendChild: script => scripts.push(script) }
        }
      });
      return {
        contentWindow, scripts,
        addEventListener(event, callback) {
          assert.equal(event, 'load');
          this.load = callback;
        },
        remove() { this.removed = true; }
      };
    }
  };
  runInNewContext(loader, { window, document, URL, navigator: {} });
  return {
    frames, status, localStorage, sessionStorage,
    choose: allow => controls.get(allow ? 'allow' : 'deny')(),
    state: window.MontazaAnalytics.state,
    fire: (event, data = { persisted: true }) => listeners.get(event)(data),
    change: (oldValue, newValue, name = key) =>
      listeners.get('storage')({ key: name, oldValue, newValue, storageArea: localStorage })
  };
}

const frameCommands = frame => Array.from(frame.contentWindow.dataLayer ?? [], args => Array.from(args));
const pageviews = frame => frameCommands(frame).filter(([command, name]) => command === 'event' && name === 'page_view');

function loadFrame(frame) {
  assert.equal(frame.src, '/analytics-frame/');
  assert.equal(frame.hidden, true);
  frame.load();
  assert.equal(frame.scripts.length, 1);
  assert.equal(frame.scripts[0].src, 'https://www.googletagmanager.com/gtag/js?id=' + tagId);
  return frame.scripts[0];
}

for (const lang of ['en', 'ar']) {
  test(lang + ': verified grant and one pageview command with document metadata', () => {
    const view = tab(undefined, { lang });
    assert.equal(view.frames.length, 0);
    view.choose(true);
    assert.match(view.localStorage.getItem(key), /^granted:/);
    assert.equal(view.state().effective, true);
    const first = view.frames[0];
    const script = loadFrame(first);
    assert.equal(pageviews(first).length, 0);
    script.onload();
    const [defaults, update, js, config, event] = frameCommands(first);
    assert.deepEqual(defaults.slice(0, 2), ['consent', 'default']);
    assert.equal(defaults[2].analytics_storage, 'denied');
    assert.deepEqual(update.slice(0, 2), ['consent', 'update']);
    assert.equal(update[2].analytics_storage, 'granted');
    assert.equal(update[2].ad_storage, 'denied');
    assert.equal(update[2].ad_user_data, 'denied');
    assert.equal(update[2].ad_personalization, 'denied');
    assert.equal(js[0], 'js');
    assert.deepEqual(config.slice(0, 2), ['config', tagId]);
    assert.equal(config[2].send_page_view, false);
    assert.equal(event[2].page_location, origin + (lang === 'en' ? '/en/cookies/' : '/cookies/'));
    assert.equal(event[2].page_title, 'Settings');
    assert.equal(event[2].page_referrer, origin + '/gardens/');
    assert.equal(pageviews(first).length, 1);

    view.fire('pagehide');
    assert.equal(first.removed, true);
    assert.equal(first.contentWindow['ga-disable-' + tagId], true);
    view.fire('pageshow');
    loadFrame(view.frames[1]).onload();
    assert.equal(pageviews(view.frames[1]).length, 0);

    view.choose(false);
    assert.equal(view.frames[1].removed, true);
    assert.equal(view.sessionStorage.getItem(veto), 'yes');
    assert.equal(view.state().effective, false);
    view.choose(true);
    assert.equal(view.sessionStorage.getItem(veto), null);
    loadFrame(view.frames[2]).onload();
    assert.equal(pageviews(view.frames[2]).length, 0);
  });
}

test('delayed shared denial and regrant, including queued grant notification', () => {
  const shared = storage([[key, 'granted']]);
  const first = tab(shared);
  const second = tab(shared);
  const frame = first.frames[0];
  loadFrame(frame).onload();
  second.choose(false);
  second.choose(true);
  const newGrant = shared.getItem(key);
  assert.notEqual(newGrant, 'granted');
  first.change('granted', 'denied');
  first.change('denied', newGrant);
  assert.equal(first.state().effective, false);
  assert.equal(first.state().deniedHere, true);
  assert.equal(frame.removed, true);
  assert.equal(frame.contentWindow['ga-disable-' + tagId], true);

  first.choose(true);
  assert.equal(first.state().effective, true);
  first.change('granted', 'denied');
  assert.equal(first.state().effective, true);
  first.change(null, null, null);
  assert.equal(first.state().effective, false);
});

test('pageshow detects missed reset and never adopts replacement permission', () => {
  const shared = storage([[key, 'granted']]);
  const sleeping = tab(shared);
  const other = tab(shared);
  sleeping.fire('pagehide');
  shared.removeItem(key);
  other.choose(true);
  sleeping.fire('pageshow');
  assert.equal(sleeping.state().deniedHere, true);
  assert.equal(sleeping.frames.length, 1);
  sleeping.choose(true);
  assert.equal(sleeping.frames.length, 2);
});

test('delayed removal of the active grant stops an already loaded tab', () => {
  const shared = storage([[key, 'granted']]);
  const first = tab(shared);
  const frame = first.frames[0];
  loadFrame(frame).onload();
  shared.removeItem(key);
  const other = tab(shared);
  other.choose(true);
  first.change('granted', null);
  assert.equal(first.state().deniedHere, true);
  assert.equal(frame.removed, true);
});

test('withdraw before or during asynchronous tag load prevents config and pageview', () => {
  const view = tab();
  view.choose(true);
  const first = view.frames[0];
  view.choose(false);
  first.load();
  assert.equal(first.scripts.length, 0);

  view.choose(true);
  const frame = view.frames[1];
  const script = loadFrame(frame);
  const late = script.onload;
  view.choose(false);
  assert.equal(script.removed, true);
  assert.equal(script.onload, null);
  late();
  assert.equal(frameCommands(frame).length, 1);
  assert.equal(pageviews(frame).length, 0);
  view.choose(true);
  loadFrame(view.frames[2]).onload();
  assert.equal(pageviews(view.frames[2]).length, 1);
});

test('unreadable or failed consent storage stays off and direct frame is inert', () => {
  const unreadable = { getItem() { throw Error('unavailable'); } };
  const view = tab(unreadable);
  view.choose(true);
  assert.equal(view.state().effective, false);
  assert.equal(view.frames.length, 0);
  const noWrite = { ...storage(), setItem() {} };
  const unsaved = tab(noWrite);
  unsaved.choose(true);
  assert.equal(unsaved.frames.length, 0);
  const direct = {};
  direct.parent = direct;
  runInNewContext(tag, { window: direct });
  assert.equal(direct.startMontazaTag, undefined);
});

test('local refusal stops the frame even if shared storage cannot be updated or removed', () => {
  const locked = { getItem: () => 'granted', setItem() {}, removeItem() {} };
  const view = tab(locked);
  loadFrame(view.frames[0]).onload();
  view.choose(false);
  assert.equal(view.sessionStorage.getItem(veto), 'yes');
  assert.equal(view.state().effective, false);
  assert.equal(view.frames[0].removed, true);
  assert.equal(tab(locked, { sessionStorage: view.sessionStorage }).frames.length, 0);
});

test('canonical Worker GET and HEAD, noindex, no-store, and empty 503', async () => {
  const env = { ASSETS: { fetch: async request => {
    assert.equal(request.method, 'GET');
    const path = new URL(request.url).pathname;
    return path === '/analytics-frame/' ? new Response(frameHtml, { headers: { 'Content-Type': 'text/html' } }) :
      new Response(tag, { headers: { 'Content-Type': 'text/javascript' } });
  } } };
  for (const path of ['/analytics-frame/', '/analytics-frame/tag.js']) {
    for (const method of ['GET', 'HEAD']) {
      const response = await worker.fetch(new Request(origin + path, { method }), env);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('X-Robots-Tag'), 'noindex');
      assert.equal(response.headers.get('Cache-Control'), 'no-store, no-transform');
      assert.equal(await response.text(), method === 'HEAD' ? '' : path.endsWith('.js') ? tag : frameHtml);
    }
  }
  for (const path of ['/analytics-frame', '/analytics-frame.html', '/analytics-frame/index', '/analytics-frame/index.html', '/analytics-frame/?q=1']) {
    for (const method of ['GET', 'HEAD']) {
      const response = await worker.fetch(new Request(origin + path, { method }), env);
      assert.equal(response.status, 308);
      assert.equal(response.headers.get('Location'), origin + '/analytics-frame/');
      assert.equal(response.headers.get('X-Robots-Tag'), 'noindex');
    }
  }
  const unavailable = await worker.fetch(new Request(origin + '/analytics-frame/'), {
    ASSETS: { fetch: () => new Response('<main>public fallback</main>', { status: 404 }) }
  });
  assert.equal(unavailable.status, 503);
  assert.equal(await unavailable.text(), '');
  assert.equal(unavailable.headers.get('X-Robots-Tag'), 'noindex');
  const method = await worker.fetch(new Request(origin + '/analytics-frame/', { method: 'POST' }), env);
  assert.equal(method.status, 405);
});

test('service worker frame and tag requests bypass cache, offline stays empty', async () => {
  const listeners = new Map();
  const requests = [];
  runInNewContext(source('public/sw.js'), {
    URL, Response,
    self: { location: { origin }, addEventListener: (event, handler) => listeners.set(event, handler) },
    fetch: (request, options) => {
      requests.push(request.url);
      assert.equal(options.cache, 'no-store');
      return Promise.reject(new Error('Offline'));
    },
    caches: { open: async () => ({
      match: request => {
        assert.equal(request.url, origin + '/analytics.js?v=3');
        return new Response(loader);
      }
    }) }
  });
  const respond = (path, mode = 'navigate') => {
    let replied;
    listeners.get('fetch')({
      request: { url: new URL(path, origin).href, method: 'GET', mode },
      respondWith: value => { replied = value; }
    });
    return replied;
  };
  for (const path of ['/analytics-frame/', '/analytics-frame/index.html', '/analytics-frame/tag.js']) {
    const offline = await respond(path);
    assert.equal(offline.status, 503);
    assert.equal(offline.headers.get('Cache-Control'), 'no-store, no-transform');
    assert.equal(offline.headers.get('X-Robots-Tag'), 'noindex');
    assert.equal(await offline.text(), '');
  }
  assert.equal(await (await respond('/analytics.js?v=3', 'same-origin')).text(), loader);
  assert.equal(respond('https://www.googletagmanager.com/gtag/js?id=' + tagId), undefined);
  assert.equal(requests.length, 3);
  assert.match(frameHtml, /name="robots" content="noindex"/);
  assert.match(source('astro.config.mjs'), /filter:[^\n]+analytics-frame/);
});
