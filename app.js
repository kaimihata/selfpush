(() => {
  const $ = (id) => document.getElementById(id);
  const status = (msg, isError = false) => {
    $('status').textContent = msg;
    $('status').classList.toggle('error', isError);
  };

  const standalone =
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  const keyField = $('public-key');
  const storageKey = `selfpush.vapidPublicKey:${new URL('./', location.href).pathname}`;
  let key;
  let subscription;

  function decodeKey(value) {
    if (!/^[A-Za-z0-9_-]{87}=?$/.test(value)) return null;
    const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
    if (raw.length !== 65 || raw.charCodeAt(0) !== 0x04) return null;
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  }

  function matchesKey(sub, bytes) {
    const current = new Uint8Array(sub.options.applicationServerKey);
    return current.length === bytes.length && current.every((byte, i) => byte === bytes[i]);
  }

  function renderSubscription() {
    const switching = Boolean(subscription && key && !matchesKey(subscription, key));
    $('switch-warning').hidden = !switching;
    $('subscribe').textContent = switching ? 'Switch key and enable notifications' : 'Enable notifications';
    $('subscribe').disabled = keyField.disabled || !key;
    $('unsubscribe').hidden = !subscription;
    $('result').hidden = !subscription || !key || switching;
    $('subscription').value = '';
    if (!$('result').hidden) {
      const { endpoint, keys } = subscription.toJSON();
      $('subscription').value = JSON.stringify({ endpoint, keys }, null, 2);
    }
  }

  function updateKey(save, siteDefault = false) {
    const value = keyField.value.trim();
    key = decodeKey(value);
    keyField.setAttribute('aria-invalid', String(!key));
    $('fingerprint').classList.toggle('error', !key);
    $('fingerprint').textContent = key
      ? `Fingerprint: ${value.slice(0, 8)}…${value.slice(-8)}${siteDefault ? ' (site default)' : ''}`
      : 'Enter a base64url VAPID public key (65 bytes starting with 0x04, uncompressed P-256).';
    renderSubscription();
    if (key && save) {
      try {
        localStorage.setItem(storageKey, value);
        if (location.hash) history.replaceState(null, '', location.pathname + location.search);
      } catch (e) {
        status(`Could not save your public key: ${e.message}`, true);
      }
    }
  }

  function loadKey() {
    const fragment = new URLSearchParams(location.hash.slice(1)).get('key');
    let custom;
    try {
      custom = fragment ?? localStorage.getItem(storageKey);
    } catch (e) {
      status(`Could not read your saved public key: ${e.message}`, true);
      updateKey(false);
      return;
    }
    keyField.value = custom ?? window.SELFPUSH_CONFIG?.vapidPublicKey ?? '';
    updateKey(fragment !== null, custom === null);
  }

  async function init() {
    loadKey();
    keyField.addEventListener('input', () => {
      if (!$('enable').hidden) status('');
      updateKey(true);
    });
    window.addEventListener('hashchange', () => {
      if (!$('enable').hidden) status('');
      loadKey();
    });

    if (isIOS && !standalone) {
      $('install').hidden = false;
      return;
    }
    if (!supported) {
      status('This browser does not support Web Push. On iPhone, use iOS 16.4+ and open from the Home Screen.', true);
      return;
    }
    const reg = await navigator.serviceWorker.register('sw.js', { scope: './' });
    await navigator.serviceWorker.ready;
    subscription = await reg.pushManager.getSubscription();
    renderSubscription();
    $('enable').hidden = false;

    async function changeSubscription(enable) {
      const requestedKey = key;
      let replaced = false;
      keyField.disabled = $('subscribe').disabled = $('unsubscribe').disabled = true;
      status(enable ? 'Enabling notifications…' : 'Unsubscribing…');
      try {
        if (enable && await Notification.requestPermission() !== 'granted') {
          status('Notifications were not allowed. Enable them in Settings > Notifications > SelfPush.', true);
          return;
        }
        // A link alone must never revoke a working subscription.
        subscription = await reg.pushManager.getSubscription();
        if (subscription && (!enable || !matchesKey(subscription, requestedKey))) {
          if (!await subscription.unsubscribe()) throw new Error('Could not remove the existing subscription.');
          subscription = null;
          replaced = enable;
        }
        if (!enable) {
          status('Unsubscribed. This device will no longer receive pushes.');
          return;
        }
        subscription ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: requestedKey });
        status(replaced
          ? 'The old subscription is no longer valid. Copy the new subscription JSON to your sender.'
          : 'Subscribed. Copy the subscription JSON to your sender.');
      } catch (e) {
        const warning = replaced ? 'The old subscription is no longer valid. ' : '';
        status(`${warning}Could not ${enable ? 'subscribe' : 'unsubscribe'}: ${e.message}`, true);
      } finally {
        keyField.disabled = $('unsubscribe').disabled = false;
        renderSubscription();
      }
    }

    $('subscribe').addEventListener('click', () => changeSubscription(true));
    $('unsubscribe').addEventListener('click', () => changeSubscription(false));

    $('local-test').addEventListener('click', async () => {
      if (Notification.permission !== 'granted') {
        status('Enable notifications first.', true);
        return;
      }
      try {
        await reg.showNotification('SelfPush', { body: 'Local notifications work on this device.', icon: 'icon-192.png' });
      } catch (e) {
        status(`Could not show a test notification: ${e.message}`, true);
      }
    });

    $('copy').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText($('subscription').value);
        status('Copied.');
      } catch {
        $('subscription').select();
        status('Select the text and copy it manually.', true);
      }
    });
  }

  init().catch((e) => status(`Error: ${e.message}`, true));
})();
