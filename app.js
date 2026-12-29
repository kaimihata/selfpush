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

  const key = (window.SELFPUSH_CONFIG && window.SELFPUSH_CONFIG.vapidPublicKey) || '';

  function urlBase64ToUint8Array(base64) {
    const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(padded);
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  }

  function showSubscription(sub) {
    const json = sub.toJSON();
    $('subscription').value = JSON.stringify({ endpoint: json.endpoint, keys: json.keys }, null, 2);
    $('result').hidden = false;
  }

  async function init() {
    if (isIOS && !standalone) {
      $('install').hidden = false;
      status('Open this page from your Home Screen to continue.');
      return;
    }
    if (!supported) {
      status('This browser does not support Web Push. On iPhone, use iOS 16.4+ and open from the Home Screen.', true);
      return;
    }
    if (!/^[A-Za-z0-9_-]{80,100}$/.test(key)) {
      status('Missing VAPID public key in config.js.', true);
      return;
    }

    const reg = await navigator.serviceWorker.register('sw.js', { scope: './' });
    await navigator.serviceWorker.ready;
    $('enable').hidden = false;

    const existing = await reg.pushManager.getSubscription();
    if (existing) {
      showSubscription(existing);
      status('Notifications are enabled on this device.');
    }

    $('subscribe').addEventListener('click', async () => {
      try {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          status('Notifications were not allowed. Enable them in Settings > Notifications > SelfPush.', true);
          return;
        }
        const sub =
          (await reg.pushManager.getSubscription()) ||
          (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) }));
        showSubscription(sub);
        status('Subscribed. Copy the subscription below.');
      } catch (e) {
        status(`Could not subscribe: ${e.message}`, true);
      }
    });

    $('local-test').addEventListener('click', async () => {
      if (Notification.permission !== 'granted') {
        status('Enable notifications first.', true);
        return;
      }
      await reg.showNotification('SelfPush', { body: 'Local notifications work on this device.', icon: 'icon-192.png' });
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

    $('unsubscribe').addEventListener('click', async () => {
      const sub = await reg.pushManager.getSubscription();
      if (sub) await sub.unsubscribe();
      $('result').hidden = true;
      $('subscription').value = '';
      status('Unsubscribed. This device will no longer receive pushes.');
    });
  }

  init().catch((e) => status(`Error: ${e.message}`, true));
})();
