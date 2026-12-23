(() => {
  if (window.MontazaAnalytics) return;
  const key = 'montaza-analytics-consent';
  const vetoKey = key + '-session-denied';
  const ar = document.documentElement.lang === 'ar';
  const status = document.getElementById('status');
  let grant = null;
  let frame = null;
  let pageviewQueued = false;
  let deniedHere = false;
  const read = (area, name) => { try { return window[area].getItem(name); } catch { return undefined; } };
  const say = (arabic, english) => { if (status) status.textContent = ar ? arabic : english; };
  const isGrant = value => value === 'granted' || (typeof value === 'string' && /^granted:[0-9a-f-]{36}$/.test(value));
  const allowed = () => grant !== null && !deniedHere &&
    read('localStorage', key) === grant && read('sessionStorage', vetoKey) === null;
  const destroyFrame = () => {
    const previous = frame;
    frame = null;
    if (!previous) return;
    try { previous.contentWindow?.stopMontazaTag?.(); } catch {}
    finally { previous.remove(); }
  };
  const mountFrame = () => {
    if (frame || !allowed()) return;
    const next = document.createElement('iframe');
    next.hidden = true;
    next.title = ar ? 'تحليلات الموقع' : 'Site analytics';
    next.src = '/analytics-frame/';
    const active = () => frame === next && allowed();
    next.addEventListener('load', () => {
      if (!active()) return;
      const location = new URL(window.location.href);
      location.hash = '';
      next.contentWindow?.startMontazaTag?.({
        page_location: location.href,
        page_title: document.title,
        page_referrer: document.referrer
      }, active, () => {
        if (!active() || pageviewQueued) return false;
        pageviewQueued = true;
        return true;
      });
    }, { once: true });
    frame = next;
    document.body.appendChild(next);
  };
  const write = (value) => {
    try { window.localStorage.setItem(key, value); return window.localStorage.getItem(key) === value; }
    catch { return false; }
  };
  const revoke = () => {
    if (write('denied')) return 'denied';
    try { window.localStorage.removeItem(key); return window.localStorage.getItem(key) === null ? 'removed' : false; }
    catch { return false; }
  };
  const veto = () => {
    try { window.sessionStorage.setItem(vetoKey, 'yes'); return window.sessionStorage.getItem(vetoKey) === 'yes'; }
    catch { return false; }
  };
  const clearVeto = () => {
    try { window.sessionStorage.removeItem(vetoKey); return window.sessionStorage.getItem(vetoKey) === null; }
    catch { return false; }
  };
  const block = () => {
    deniedHere = true;
    grant = null;
    destroyFrame();
    return veto();
  };
  const sharedRefusal = () => {
    block();
    say('توقفت التحليلات هنا بعد تغيير الإذن. يلزم السماح من هذه الصفحة لإعادة تشغيلها.', 'Analytics stopped here after a permission change. Allow from this page to restart them.');
  };
  const choose = (allow) => {
    if (!allow) {
      const sessionOff = block();
      const sharedOff = revoke();
      if (sharedOff === 'denied') say('حُفظ الرفض. التحليلات الإضافية متوقفة هنا؛ لا يمكن استرجاع بيانات سبق إرسالها.', 'Rejection saved. Further analytics are off here; previously sent data cannot be recalled.');
      else if (sharedOff === 'removed') say('تأكد حذف الإذن المخزن. التحليلات متوقفة هنا؛ قد تحتاج إلى اختيار جديد لاحقاً.', 'Stored permission was verifiably removed. Analytics are off here; you may need to choose again later.');
      else if (sessionOff) say('لم يتأكد حفظ الرفض. التحليلات متوقفة في هذه الصفحة وجلسة هذا التبويب، لكن إذناً مخزناً قد يبقى صالحاً في تبويب أو جلسة جديدة.', 'Rejection could not be confirmed saved. Analytics are off on this page and in this tab session, but stored permission may remain usable in another tab or a new session.');
      else say('لم يتأكد حفظ الرفض. التحليلات متوقفة في هذه الصفحة فقط؛ قد يبقى إذن مخزن صالحاً عند فتح صفحة أو تبويب آخر.', 'Rejection could not be confirmed saved. Analytics are off on this page only; stored permission may remain usable on another page or tab.');
      return { saved: sharedOff, effective: false };
    }
    if (allowed()) {
      mountFrame();
      return { saved: true, effective: true };
    }
    destroyFrame();
    const stored = read('localStorage', key);
    // Reuse a current grant. A grant issued after a reset gets a new identity.
    const version = isGrant(stored) ? null : window.crypto?.randomUUID?.();
    const nextGrant = version ? 'granted:' + version : stored;
    const cleared = clearVeto();
    const saved = cleared && isGrant(nextGrant) && (version ? write(nextGrant) : read('localStorage', key) === nextGrant);
    if (!saved || read('localStorage', key) !== nextGrant || read('sessionStorage', vetoKey) !== null) {
      const sessionOff = block();
      const sharedOff = revoke();
      if (sharedOff) say('لم تُحفظ الموافقة. التحليلات متوقفة هنا وتأكد عدم بقاء إذن مشترك؛ قد تحتاج لاختيار جديد.', 'Permission was not saved. Analytics are off here and shared refusal or permission removal was confirmed; you may need to choose again.');
      else if (sessionOff) say('لم يتأكد حفظ الموافقة. التحليلات متوقفة في الصفحة وجلسة التبويب؛ قد يبقى إذن من هذه المحاولة أو إذن سابق صالحاً في تبويب أو جلسة جديدة.', 'Permission was not confirmed saved. Analytics are off on this page and tab session; permission from this attempt or an earlier choice may remain usable in another tab or new session.');
      else say('لم يتأكد حفظ الموافقة. التحليلات متوقفة في هذه الصفحة فقط؛ قد يبقى إذن من هذه المحاولة أو إذن سابق صالحاً عند الفتح مجدداً أو في تبويب آخر.', 'Permission was not confirmed saved. Analytics are off on this page only; permission from this attempt or an earlier choice may remain usable on reopening or in another tab.');
      return { saved: false, effective: false };
    }
    deniedHere = false;
    grant = nextGrant;
    mountFrame();
    say('حُفظت الموافقة. يمكن تحميل Google Analytics الآن؛ يمكنك سحبها من هذه الإعدادات لاحقاً.', 'Permission saved. Google Analytics may load now; you can withdraw it in these settings later.');
    return { saved: true, effective: true };
  };
  const stored = read('localStorage', key);
  const blocked = read('sessionStorage', vetoKey);
  if (isGrant(stored) && blocked === null) {
    grant = stored;
    mountFrame();
    say('الاختيار الحالي: التحليلات مسموحة.', 'Current choice: analytics allowed.');
  } else {
    say('التحليلات متوقفة هنا. يمكنك السماح بها أو رفضها؛ لن نفترض الإذن إذا تعذر قراءة الإعداد.', 'Analytics are off here. You can allow or reject them; an unreadable setting is not treated as permission.');
  }
  document.getElementById('allow')?.addEventListener('click', () => choose(true));
  document.getElementById('deny')?.addEventListener('click', () => choose(false));
  window.addEventListener('storage', (event) => {
    if (grant === null || (event.key !== key && event.key !== null)) return;
    try {
      if (event.storageArea !== window.localStorage) return;
    } catch {
      sharedRefusal();
      return;
    }
    // A delivered reset invalidates this grant even when shared storage already holds a new one.
    if (event.key === null || (event.oldValue === grant && event.newValue !== grant) || !allowed()) sharedRefusal();
  });
  window.addEventListener('pagehide', destroyFrame);
  window.addEventListener('pageshow', () => {
    if (grant === null) return;
    if (allowed()) mountFrame();
    else sharedRefusal();
  });
  window.MontazaAnalytics = { choose, state: () => ({ effective: allowed(), frameMounted: Boolean(frame), deniedHere }) };
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !['localhost', '127.0.0.1'].includes(location.hostname)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
})();
