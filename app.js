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
  const scopeURL = new URL('./', location.href);
  const storageKey = `selfpush.vapidPublicKey:${scopeURL.pathname}`;
  const iconStorageKey = `selfpush.icon:${scopeURL.pathname}`;
  const nameStorageKey = `selfpush.name:${scopeURL.pathname}`;
  // sw.js reads the generated icon from this cache entry.
  const settingsCacheName = `selfpush-settings:${scopeURL.pathname}`;
  const iconCacheURL = new URL('notification-icon', scopeURL).href;
  const defaultName = 'SelfPush';
  const manifestLink = document.querySelector('link[rel="manifest"]');
  const defaultManifest = manifestLink.href;
  const iconFonts = 'system-ui, -apple-system, "Segoe UI", sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"';
  const defaultIconColor = '#0d1117';
  const iconPreview = $('icon-preview');
  let key;
  let subscription;
  let icon = null;
  let iconImage = null;
  let defaultIcon = null;
  let iconDataUrl = null;
  let iconWrite = Promise.resolve();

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

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not load the image.'));
      image.src = src;
    });
  }

  function textColor(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#000' : '#fff';
  }

  function drawIcon() {
    const ctx = iconPreview.getContext('2d');
    const size = iconPreview.width;
    ctx.clearRect(0, 0, size, size);
    if (!icon) {
      if (defaultIcon) ctx.drawImage(defaultIcon, 0, 0, size, size);
      return null;
    }
    ctx.fillStyle = icon.color;
    ctx.fillRect(0, 0, size, size);
    if (iconImage) {
      ctx.drawImage(iconImage, 0, 0, size, size);
    } else if (icon.text) {
      let fontSize = size * 0.6;
      ctx.font = `600 ${fontSize}px ${iconFonts}`;
      const width = ctx.measureText(icon.text).width;
      if (width > size * 0.8) {
        fontSize *= (size * 0.8) / width;
        ctx.font = `600 ${fontSize}px ${iconFonts}`;
      }
      const metrics = ctx.measureText(icon.text);
      ctx.textAlign = 'center';
      ctx.fillStyle = textColor(icon.color);
      ctx.fillText(icon.text, size / 2, size / 2 + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2);
    }
    return iconPreview.toDataURL('image/png');
  }

  // iOS reads apple-touch-icon from the live page when the user taps Add to Home Screen.
  function applyIcon(save) {
    iconDataUrl = drawIcon();
    const link = document.createElement('link');
    link.rel = 'apple-touch-icon';
    link.href = iconDataUrl || 'apple-touch-icon.png';
    document.querySelector('link[rel="apple-touch-icon"]').replaceWith(link);

    const settings = icon && { ...icon };
    const dataUrl = iconDataUrl;
    // Serialize cache writes so quick edits can't land out of order.
    iconWrite = iconWrite.then(async () => {
      if (save) {
        if (settings) localStorage.setItem(iconStorageKey, JSON.stringify(settings));
        else localStorage.removeItem(iconStorageKey);
      }
      if (!('caches' in window)) return;
      const cache = await caches.open(settingsCacheName);
      if (dataUrl) await cache.put(iconCacheURL, new Response(dataUrl));
      else await cache.delete(iconCacheURL);
    }).catch((e) => status(`Could not save the icon: ${e.message}`, true));
    return iconWrite;
  }

  function cleanName(value) {
    return String(value ?? '').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 30);
  }

  // An inline manifest keeps the name local and needs absolute URLs for the install scope and icons.
  function namedManifest(name) {
    const color = document.querySelector('meta[name="theme-color"]').content;
    const manifest = {
      name, short_name: name, display: 'standalone',
      id: './', start_url: scopeURL.href, scope: scopeURL.href,
      theme_color: color, background_color: color,
      icons: [192, 512].map((size) => ({
        src: new URL(`icon-${size}.png`, scopeURL).href, sizes: `${size}x${size}`, type: 'image/png',
      })),
    };
    return `data:application/manifest+json,${encodeURIComponent(JSON.stringify(manifest))}`;
  }

  function setupName() {
    const field = $('app-name');
    try {
      field.value = cleanName(localStorage.getItem(nameStorageKey));
    } catch (e) {
      status(`Could not read your saved Home Screen name: ${e.message}`, true);
    }

    function applyName() {
      const name = cleanName(field.value) || defaultName;
      document.title = name;
      document.querySelector('meta[name="apple-mobile-web-app-title"]').content = name;
      $('preview-name').textContent = name;
      manifestLink.href = name === defaultName ? defaultManifest : namedManifest(name);
      return name;
    }

    applyName();
    field.addEventListener('input', () => {
      const name = applyName();
      try {
        if (name === defaultName) localStorage.removeItem(nameStorageKey);
        else localStorage.setItem(nameStorageKey, name);
      } catch (e) {
        status(`Could not save your Home Screen name: ${e.message}`, true);
      }
    });
  }

  async function loadSavedIcon() {
    try {
      const saved = JSON.parse(localStorage.getItem(iconStorageKey));
      if (!saved || !/^#[0-9a-f]{6}$/i.test(saved.color)) return;
      if (typeof saved.image === 'string' && saved.image.startsWith('data:image/png;base64,')) {
        iconImage = await loadImage(saved.image);
        icon = { color: saved.color, image: saved.image };
      } else if (typeof saved.text === 'string') {
        icon = { color: saved.color, text: saved.text.slice(0, 16) };
      }
    } catch {
      icon = iconImage = null;
    }
  }

  async function setupIcon() {
    if (isIOS && standalone) {
      $('icon-settings').hidden = true;
      $('icon-locked').hidden = false;
      return;
    }
    setupName();
    try {
      defaultIcon = await loadImage('apple-touch-icon.png');
    } catch { /* The preview stays blank; the static icon link still works. */ }
    await loadSavedIcon();
    $('icon-color').value = icon?.color ?? defaultIconColor;
    $('icon-text').value = icon?.text ?? '';
    applyIcon(false);

    const useText = () => {
      iconImage = null;
      $('icon-file').value = '';
      icon = { color: $('icon-color').value, text: $('icon-text').value.trim() };
      applyIcon(true);
    };
    for (const button of $('icon-presets').querySelectorAll('button')) {
      button.addEventListener('click', () => {
        $('icon-text').value = button.textContent;
        useText();
      });
    }
    $('icon-text').addEventListener('input', useText);
    $('icon-color').addEventListener('input', () => {
      if (!icon) return useText();
      icon = { ...icon, color: $('icon-color').value };
      applyIcon(true);
    });
    $('icon-file').addEventListener('change', async () => {
      const file = $('icon-file').files[0];
      if (!file) return;
      try {
        if (file.size > 20 * 1024 * 1024) throw new Error('choose an image under 20 MB.');
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = iconPreview.width;
        const side = Math.min(bitmap.width, bitmap.height);
        canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2,
          side, side, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        iconImage = canvas;
        icon = { color: $('icon-color').value, image: canvas.toDataURL('image/png') };
        $('icon-text').value = '';
        status('');
        applyIcon(true);
      } catch (e) {
        $('icon-file').value = '';
        status(`Could not use that image: ${e.message}`, true);
      }
    });
    $('icon-reset').addEventListener('click', () => {
      icon = iconImage = null;
      $('icon-text').value = '';
      $('icon-file').value = '';
      $('icon-color').value = defaultIconColor;
      applyIcon(true);
    });
  }

  async function init() {
    loadKey();
    await setupIcon();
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
          status('Notifications were not allowed. Enable them for this app in Settings > Notifications.', true);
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
        await reg.showNotification('Test notification', { body: 'Local notifications work on this device.', icon: iconDataUrl || 'icon-192.png' });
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
