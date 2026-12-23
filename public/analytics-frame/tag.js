(() => {
  if (window.parent === window) return;
  const id = 'G-HXM22WWPKP';
  const disabled = 'ga-disable-' + id;
  let script;
  window[disabled] = true;
  window.stopMontazaTag = () => {
    window[disabled] = true;
    if (script) {
      script.onload = null;
      script.remove();
    }
  };
  window.startMontazaTag = (page, allowed, claimPageview) => {
    if (script || !allowed()) return;
    window.dataLayer = [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    const refusal = {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    };
    window.gtag('consent', 'default', refusal);
    script = document.createElement('script');
    script.async = true;
    script.onload = () => {
      script.onload = null;
      if (!allowed()) return;
      window[disabled] = false;
      window.gtag('consent', 'update', { ...refusal, analytics_storage: 'granted' });
      window.gtag('js', new Date());
      window.gtag('config', id, {
        ...page,
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false
      });
      if (claimPageview()) window.gtag('event', 'page_view', page);
    };
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
    document.head.appendChild(script);
  };
})();
