'use strict';

(() => {
  const defaults = {
    owner: '',
    repo: 'RustPilot',
    releaseRepo: '',
    fallbackVersion: '1.2.4',
    fallbackSize: 128474732,
    fallbackDate: '2026-12-14T11:59:47Z',
    downloadUrl: '',
    notes: [
      'Кнопки окна, полноэкранный режим и F11.',
      'Размер и положение окна сохраняются между запусками.',
      'Данные обновляются без подёргивания интерфейса.',
      'Блок «Быстрый доступ» на обзоре.',
    ],
  };
  const cfg = { ...defaults, ...(window.RUSTPILOT_SITE || {}) };
  const qs = (selector, root = document) => root.querySelector(selector);
  const qsa = (selector, root = document) => [...root.querySelectorAll(selector)];

  const escapeHtml = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const formatBytes = (bytes) => {
    const number = Number(bytes);
    if (!Number.isFinite(number) || number <= 0) return '~128 МБ';
    if (number >= 1000 * 1000 * 1000) return `${(number / (1000 * 1000 * 1000)).toFixed(1).replace('.', ',')} ГБ`;
    return `${Math.round(number / (1000 * 1000))} МБ`;
  };

  const formatDate = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
  };

  const versionLabel = (value) => `v${String(value || '').replace(/^v/i, '') || cfg.fallbackVersion}`;

  const inferOwner = () => {
    if (cfg.owner) return String(cfg.owner).trim();
    const host = location.hostname.toLowerCase();
    if (host.endsWith('.github.io')) return host.slice(0, -'.github.io'.length).split('.').pop();
    return '';
  };

  const inferRepo = () => {
    if (cfg.repo) return String(cfg.repo).trim();
    const segment = decodeURIComponent(location.pathname.split('/').filter(Boolean)[0] || '');
    if (location.hostname.toLowerCase().endsWith('.github.io') && segment && !segment.includes('.')) return segment;
    return 'RustPilot';
  };

  const owner = inferOwner();
  const repo = inferRepo();
  const releaseRepo = String(cfg.releaseRepo || repo).trim();
  const hasRepo = Boolean(owner && releaseRepo);
  const repoUrl = hasRepo ? `https://github.com/${owner}/${releaseRepo}` : '';
  const releasesUrl = hasRepo ? `${repoUrl}/releases` : '';
  const latestApi = hasRepo ? `https://api.github.com/repos/${owner}/${releaseRepo}/releases/latest` : '';
  const cacheKey = hasRepo ? `rustpilot-release:${owner}/${releaseRepo}` : '';

  const setText = (selector, text) => {
    qsa(selector).forEach((element) => { element.textContent = text; });
  };

  const setStatus = (text, state) => {
    const element = qs('#release-status');
    if (!element) return;
    const dot = qs('.status-dot', element);
    const label = qs('span:last-child', element);
    if (label) label.textContent = text;
    else element.textContent = text;
    element.classList.toggle('is-ok', state === 'ok');
    element.classList.toggle('is-error', state === 'error');
    if (!dot) {
      const marker = document.createElement('span');
      marker.className = 'status-dot';
      element.prepend(marker);
    }
  };

  let toastTimer = null;
  const showToast = (message) => {
    const toast = qs('#toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3600);
  };

  const setDownload = (url, label) => {
    const secondary = qs('#download-secondary');
    if (secondary) {
      secondary.href = url || '#download';
      if (label) {
        const span = qs('span', secondary);
        if (span) span.textContent = label;
      }
      secondary.toggleAttribute('aria-disabled', !url);
    }
    if (url) {
      const primary = qs('#download-primary');
      if (primary) primary.href = url;
    }
  };

  const renderNotes = (notes) => {
    if (Array.isArray(notes)) {
      return `<ul>${notes.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
    }
    const lines = String(notes || '').replace(/\r/g, '').split('\n');
    const output = [];
    let listOpen = false;
    const closeList = () => {
      if (listOpen) {
        output.push('</ul>');
        listOpen = false;
      }
    };
    const inline = (line) => escapeHtml(line)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    for (const raw of lines) {
      const line = raw.trim();
      if (!line) {
        closeList();
        continue;
      }
      const heading = line.match(/^#{1,4}\s+(.+)$/);
      if (heading) {
        closeList();
        output.push(`<h4>${inline(heading[1])}</h4>`);
        continue;
      }
      const bullet = line.match(/^[-*]\s+(.+)$/);
      if (bullet) {
        if (!listOpen) {
          output.push('<ul>');
          listOpen = true;
        }
        output.push(`<li>${inline(bullet[1])}</li>`);
        continue;
      }
      closeList();
      output.push(`<p>${inline(line)}</p>`);
    }
    closeList();
    return output.join('') || '<p>Обновление стабильности и интерфейса.</p>';
  };

  const applyRelease = (release) => {
    const version = String(release.tag_name || release.name || cfg.fallbackVersion).replace(/^v/i, '');
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const installer = assets.find((asset) => /RustPilot-Setup-.*\.exe$/i.test(asset.name))
      || assets.find((asset) => /\.exe$/i.test(asset.name));
    const updatedAt = release.published_at || release.created_at || '';
    const notes = release.body || cfg.notes;

    setText('[data-release-version]', versionLabel(version));
    setText('[data-release-size]', installer ? formatBytes(installer.size) : '—');
    setText('[data-release-date]', formatDate(updatedAt));
    setText('#release-name', release.name || `RustPilot ${version}`);
    qsa('[data-release-version]').forEach((element) => { element.textContent = versionLabel(version); });
    const notesElement = qs('#release-notes');
    if (notesElement) notesElement.innerHTML = renderNotes(notes);

    const releasePage = release.html_url || releasesUrl;
    const notesLink = qs('#release-notes-link');
    if (notesLink && releasePage) notesLink.href = releasePage;
    const releaseLink = qs('#release-link');
    if (releaseLink && releasePage) releaseLink.href = releasePage;

    if (installer && installer.browser_download_url) {
      setDownload(installer.browser_download_url, 'Скачать установщик');
      setStatus('Последний релиз на GitHub', 'ok');
    } else {
      setDownload(releasePage, 'Открыть Releases');
      setStatus('Релиз без установщика', 'error');
    }
  };

  const applyFallback = () => {
    setText('[data-release-version]', versionLabel(cfg.fallbackVersion));
    setText('[data-release-size]', formatBytes(cfg.fallbackSize));
    setText('[data-release-date]', formatDate(cfg.fallbackDate));
    setText('#release-name', `RustPilot ${cfg.fallbackVersion}`);
    const notesElement = qs('#release-notes');
    if (notesElement) notesElement.innerHTML = renderNotes(cfg.notes);

    const override = String(cfg.downloadUrl || '').trim();
    if (override) {
      setDownload(override, 'Скачать установщик');
      setStatus('Прямая загрузка', 'ok');
    } else if (hasRepo) {
      setDownload(releasesUrl, 'Открыть Releases');
      setStatus('Проверяем GitHub', '');
    } else {
      setDownload('', 'Скачать установщик');
      setStatus('Релиз скоро', '');
    }

    const footerRepo = qs('#footer-repo');
    if (footerRepo) {
      if (hasRepo) footerRepo.href = repoUrl;
      else footerRepo.hidden = true;
    }
    const releaseLink = qs('#release-link');
    if (releaseLink) releaseLink.href = releasesUrl || '#download';
    const notesLink = qs('#release-notes-link');
    if (notesLink) notesLink.href = releasesUrl || '#download';
  };

  const readCache = () => {
    if (!cacheKey) return null;
    try {
      const value = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
      if (!value || !value.data || Date.now() - Number(value.at) > 5 * 60 * 1000) return null;
      return value.data;
    } catch (_) {
      return null;
    }
  };

  const writeCache = (data) => {
    if (!cacheKey) return;
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), data }));
    } catch (_) {
      /* storage may be disabled */
    }
  };

  const loadRelease = async () => {
    if (!latestApi) return;
    const cached = readCache();
    if (cached) {
      applyRelease(cached);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(latestApi, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: controller.signal,
      });
      if (response.status === 404) {
        setStatus('Релиз готовится', '');
        setDownload(releasesUrl, 'Открыть Releases');
        return;
      }
      if (!response.ok) throw new Error(`GitHub API ${response.status}`);
      const data = await response.json();
      writeCache(data);
      applyRelease(data);
    } catch (_) {
      setStatus('GitHub недоступен', 'error');
      setDownload(releasesUrl, 'Открыть Releases');
    } finally {
      clearTimeout(timer);
    }
  };

  const setupLightbox = () => {
    const dialog = qs('#lightbox');
    const image = qs('#lightbox-image');
    const caption = qs('#lightbox-caption');
    if (!dialog || !image || !caption) return;

    qsa('.shot').forEach((button) => {
      button.addEventListener('click', () => {
        const source = button.dataset.full;
        if (!source) return;
        image.src = source;
        image.alt = qs('img', button)?.alt || button.dataset.caption || 'Скриншот RustPilot';
        caption.textContent = button.dataset.caption || '';
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      });
    });

    const close = () => {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    };
    qs('.lightbox-close', dialog)?.addEventListener('click', close);
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) close();
    });
  };

  const year = qs('#year');
  if (year) year.textContent = String(new Date().getFullYear());

  applyFallback();
  setupLightbox();
  loadRelease();
})();
