(() => {
  'use strict';
  const config = window.KazuchiMetricsConfig;
  if (!config || !/^[a-z0-9-]+$/.test(config.game)) return;
  const key = 'kazuchi.analytics.' + config.game + '.v1';
  const production = location.protocol === 'https:' && location.hostname === config.host
    && location.pathname.startsWith(config.path) && /^G-[A-Z0-9]+$/.test(config.measurementId || '');
  const test = !production && ['localhost', '127.0.0.1'].includes(location.hostname);
  let consent, playing = false, visibleSince = null, remainder = 0, stage = 'play';
  let lastAction = 0, errors = 0, loaded = false;
  const reached = new Set();
  try { consent = localStorage.getItem(key) === 'yes'; } catch { consent = false; }

  function tag(...args) { (window.dataLayer ||= []).push(args); }
  function load() {
    if (loaded || !production || !consent) return;
    loaded = true;
    tag('js', new Date());
    tag('config', config.measurementId, {
      send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
      page_location: location.origin + location.pathname, page_referrer: ''
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + config.measurementId;
    document.head.appendChild(script);
  }
  function send(event, params = {}) {
    if (!consent) return;
    if (test) {
      window.dispatchEvent(new CustomEvent('kazuchi-metrics-test', {detail: {event, ...params}}));
    } else if (production) {
      load();
      tag('event', event, {...params, send_to: config.measurementId,
        page_location: location.origin + location.pathname, page_referrer: ''});
    }
  }
  function flush() {
    if (visibleSince === null) return;
    const now = performance.now();
    const end = config.passive ? now : Math.min(now, lastAction + 120000);
    remainder += Math.max(0, end - visibleSince);
    const seconds = Math.floor(remainder / 1000);
    remainder -= seconds * 1000;
    visibleSince = now;
    if (seconds) send('kz_play_time', {value: seconds});
  }
  function action(next = 'play') {
    if (!consent || document.hidden) return;
    const now = performance.now();
    if (!playing || (!config.passive && now - lastAction > 1800000)) {
      flush();
      remainder = 0;
      reached.clear();
      stage = 'play';
      playing = true;
      send('kz_play_start');
      try {
        const previous = Number(localStorage.getItem(key + '.last-play'));
        if (previous && Date.now() - previous >= 1800000) send('kz_returning_play');
        localStorage.setItem(key + '.last-play', String(Date.now()));
      } catch {}
    }
    lastAction = now;
    visibleSince ??= now;
    if (config.stages.includes(next)) stage = next;
    if (!reached.has(stage)) {
      reached.add(stage);
      send('kz_stage_' + stage);
    }
  }
  function exit() {
    flush();
    if (visibleSince !== null && playing) send('kz_exit_' + stage);
    visibleSince = null;
  }
  window.KazuchiMetrics = Object.freeze({action, replacesLegacy: production || test, get started() { return playing; }});
  if (!production && !test) return;
  addEventListener('pagehide', exit);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) exit();
    else if (consent && playing && config.passive) visibleSince = performance.now();
  });
  setInterval(flush, 15000);
  function reportError(event) {
    if (errors >= 8 || !consent) return;
    if (event.type === 'error' && event.target !== window) return;
    errors++;
    send('kz_client_error', {error_kind: event.type === 'error' ? 'script' : 'promise'});
  }
  addEventListener('error', reportError);
  addEventListener('unhandledrejection', reportError);
  const install = () => {
    const footer = document.querySelector('footer') || document.body;
    const panel = document.createElement('details');
    panel.className = 'kazuchi-metrics-settings';
    panel.innerHTML = '<summary>利用状況の計測・プライバシー / Analytics & privacy</summary><p>Kazuchiはゲーム改善のため、同意した場合に限り、Google Analyticsへプレイ開始、プレイ時間、進行、エラー種別、ブラウザ・端末等の情報を送信します。Google Analyticsではおおまかな地域が集計され、ブラウザの識別にCookieが使われます。氏名、メール、ゲームのセーブ内容、エラー本文はこの計測コードから送信しません。下のボタンでいつでも変更できます。</p><p lang="en">Optional Google Analytics measures play, progress, error categories, approximate region and device. Analytics uses browser cookies. This integration sends no names, emails, save contents or error text. You can change your choice below.</p><p><a href="https://policies.google.com/technologies/partner-sites?hl=ja" target="_blank" rel="noopener noreferrer">Googleによるデータ利用 / Google data use</a></p>';
    const button = document.createElement('button');
    button.type = 'button';
    const label = () => {button.textContent = consent ? '計測を停止 / Disable analytics' : '任意の計測に同意 / Enable analytics';};
    label();
    panel.append(button);
    button.addEventListener('click', () => {
      consent = !consent;
      try { localStorage.setItem(key, consent ? 'yes' : 'no'); } catch {}
      if (production) window['ga-disable-' + config.measurementId] = !consent;
      if (consent) load();
      else {
        try { localStorage.removeItem(key + '.last-play'); } catch {}
        playing = false;
        visibleSince = null;
        remainder = 0;
      }
      label();
    });
    if (config.feedback && /^https:\/\/(docs\.google\.com\/forms\/|forms\.gle\/)/.test(config.feedback)) {
      const feedback = document.createElement('a');
      feedback.href = config.feedback;
      feedback.target = '_blank';
      feedback.rel = 'noopener noreferrer';
      feedback.textContent = '感想・改善要望 / Feedback';
      panel.append(document.createElement('br'), feedback);
    }
    footer.append(panel);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, {once: true});
  else install();
})();
