const h = React.createElement;

function readFileAsDataUrl(file) {
  return new Promise(function (resolve, reject) {
    const fr = new FileReader();
    fr.onload = function () { resolve(fr.result); };
    fr.onerror = function () { reject(new Error('read failed')); };
    fr.readAsDataURL(file);
  });
}

function dominantColor(dataUrl) {
  return new Promise(function (resolve, reject) {
    const img = new Image();
    img.onload = function () {
      try {
        const W = 32, H = 32;
        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const g = canvas.getContext('2d');
        g.drawImage(img, 0, 0, W, H);
        const d = g.getImageData(0, 0, W, H).data;
        const buckets = {};
        const order = [];
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], gg = d[i + 1], b = d[i + 2], a = d[i + 3];
          if (a < 128) continue;
          const key = ((r >> 6) << 4) | ((gg >> 6) << 2) | (b >> 6);
          if (!buckets[key]) {
            buckets[key] = { r: 0, g: 0, b: 0, n: 0 };
            order.push(key);
          }
          buckets[key].r += r;
          buckets[key].g += gg;
          buckets[key].b += b;
          buckets[key].n += 1;
        }
        let best = null;
        for (let j = 0; j < order.length; j++) {
          const bk = buckets[order[j]];
          if (best === null || bk.n > best.n) best = bk;
        }
        if (best === null || best.n === 0) {
          resolve({ r: 128, g: 128, b: 128 });
          return;
        }
        resolve({
          r: Math.round(best.r / best.n),
          g: Math.round(best.g / best.n),
          b: Math.round(best.b / best.n)
        });
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = function () { reject(new Error('image decode failed')); };
    img.src = dataUrl;
  });
}

function hex(color) {
  const p = function (n) {
    const s = n.toString(16);
    return s.length === 1 ? '0' + s : s;
  };
  return '#' + p(color.r) + p(color.g) + p(color.b);
}

function rgba(color, alpha) {
  return 'rgba(' + color.r + ', ' + color.g + ', ' + color.b + ', ' + alpha + ')';
}

function isImageName(name) {
  const lower = String(name).toLowerCase();
  return lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') || lower.endsWith('.gif') || lower.endsWith('.avif') ||
    lower.endsWith('.bmp') || lower.endsWith('.svg');
}

function computeWorkspacePath(wsState) {
  if (!wsState || !wsState.items || wsState.items.length === 0) return '';
  const items = wsState.items;
  const recent = wsState.recentWorkspaceId;
  let ws = null;
  if (recent) {
    for (let i = 0; i < items.length; i++) {
      if (items[i].workspaceId === recent) { ws = items[i]; break; }
    }
  }
  if (!ws) ws = items[0];
  return (ws && typeof ws.path === 'string') ? ws.path : '';
}

function Section(props) {
  return h('div', { style: { marginBottom: 22 } }, props.children);
}

function Label(props) {
  return h('div', { style: { fontSize: 13, fontWeight: 600, marginBottom: 8, color: 'var(--dsw-alias-label-primary)' } }, props.children);
}

function Hint(props) {
  return h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)', marginTop: 6 } }, props.children);
}

function ErrorText(props) {
  return h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-state-error-primary)', marginTop: 6 } }, props.children);
}

const buttonStyle = {
  padding: '7px 14px',
  borderRadius: 7,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-bg-layer-1)',
  color: 'var(--dsw-alias-label-primary)',
  cursor: 'pointer',
  fontSize: 13
};

const inputStyle = {
  padding: '7px 10px',
  borderRadius: 7,
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-bg-layer-1)',
  color: 'var(--dsw-alias-label-primary)',
  fontSize: 13,
  flex: 1
};

const rowStyle = {
  padding: '6px 8px',
  borderRadius: 6,
  cursor: 'pointer',
  fontSize: 13,
  color: 'var(--dsw-alias-label-primary)',
  userSelect: 'none'
};

const LEGACY_KEY = 'dsh-bgwall-state';

return {
  apply(ctx) {
    const theme = ctx.get('theme');
    const slots = ctx.get('slots');
    if (slots === undefined) return;

    let disposeCss = null;
    let disposeTheme = null;
    let currentDir = '';
    let saveLater = null;

    // Persistent background state: lives at plugin scope so it survives the
    // settings panel mounting/unmounting (the panel remounts every time it opens).
    const bg = { image: null, blur: 0, alpha: 0.55, baseOpacity: 0.5, zoom: 100, panX: 50, panY: 50 };

    function persistState(dir) {
      if (!dir) return;
      const state = bg.image ? {
        image: { dataUrl: bg.image.dataUrl, color: bg.image.color },
        blur: bg.blur, alpha: bg.alpha, baseOpacity: bg.baseOpacity,
        zoom: bg.zoom, panX: bg.panX, panY: bg.panY
      } : null;
      host.call('saveState', { dir: dir, state: state }).catch(function () {});
    }

    function queueSave() {
      if (saveLater) saveLater();
      else persistState(currentDir);
    }

    // One-time migration from the v7 localStorage persistence.
    function loadLegacyState() {
      try {
        const raw = localStorage.getItem(LEGACY_KEY);
        if (!raw) return null;
        const s = JSON.parse(raw);
        if (!s || !s.image || !s.image.dataUrl || !s.image.color) return null;
        return s;
      } catch (e) {
        return null;
      }
    }

    function clearLegacyState() {
      try { localStorage.removeItem(LEGACY_KEY); } catch (e) {}
    }

    function restoreFromState(s) {
      if (!s || !s.image || !s.image.dataUrl || !s.image.color) return false;
      bg.image = { dataUrl: s.image.dataUrl, color: s.image.color };
      if (typeof s.blur === 'number') bg.blur = s.blur;
      if (typeof s.alpha === 'number') bg.alpha = s.alpha;
      if (typeof s.baseOpacity === 'number') bg.baseOpacity = s.baseOpacity;
      if (typeof s.zoom === 'number') bg.zoom = s.zoom;
      if (typeof s.panX === 'number') bg.panX = s.panX;
      if (typeof s.panY === 'number') bg.panY = s.panY;
      applyCss();
      applyTheme();
      return true;
    }

    function tryRestore(dir) {
      if (!dir) return;
      host.call('loadState', { dir: dir })
        .then(function (res) {
          const s = res && res.state;
          if (restoreFromState(s)) return;
          const legacy = loadLegacyState();
          if (legacy && restoreFromState(legacy)) {
            persistState(dir);
            clearLegacyState();
          }
        })
        .catch(function () {});
    }

    function applyCss() {
      if (disposeCss !== null) { disposeCss(); disposeCss = null; }
      if (bg.image === null || bg.image === undefined) return;
      disposeCss = styles.insert(
        'body::before{' +
        "content:'';position:fixed;inset:-60px;z-index:-1;pointer-events:none;" +
        'background-image:url(' + JSON.stringify(bg.image.dataUrl) + ');' +
        'background-size:cover;' +
        'background-position:' + bg.panX + '% ' + bg.panY + '%;' +
        'transform:scale(' + (bg.zoom / 100) + ');' +
        'filter:blur(' + bg.blur + 'px);' +
        '}'
      );
    }

    function applyTheme() {
      if (disposeTheme !== null) { disposeTheme(); disposeTheme = null; }
      if (theme === undefined || bg.image === null || bg.image === undefined) return;
      const tint = rgba(bg.image.color, bg.alpha);
      disposeTheme = theme.overrideTokens('background-wallpaper', {
        '--dsw-alias-bg-base': {
          light: 'rgba(248, 248, 250, ' + bg.baseOpacity + ')',
          dark: 'rgba(16, 17, 19, ' + bg.baseOpacity + ')'
        },
        '--dsw-specific-sidebar-fill': {
          light: tint,
          dark: tint
        }
      });
    }

    function clearTheme() {
      if (disposeTheme !== null) { disposeTheme(); disposeTheme = null; }
    }

    const timer = ctx.get('timer');
    if (timer) {
      const d = timer.debounce(function () { if (currentDir) persistState(currentDir); }, 400);
      saveLater = d;
      ctx.effect(function () { return function () { d.dispose(); }; });
    }

    // Restore from the workspace state file as soon as the plugin loads, so the
    // background survives page reloads and platform restarts. Waits for the
    // workspace baseline if it is not loaded yet.
    (function restore() {
      const workspaces = ctx.get('workspaces');
      if (!workspaces || !workspaces.list) return;
      const snap = workspaces.list.getSnapshot();
      const p = computeWorkspacePath(snap);
      if (p) { tryRestore(p); return; }
      let done = false;
      let unsub = null;
      unsub = workspaces.list.subscribe(function () {
        if (done) return;
        const s2 = workspaces.list.getSnapshot();
        const p2 = computeWorkspacePath(s2);
        if (p2) {
          done = true;
          tryRestore(p2);
          if (unsub) unsub();
        }
      });
      ctx.effect(function () { return function () { if (unsub) unsub(); }; });
    })();

    function SettingsPanel(props) {
      const useWorkspaces = (props && props.useWorkspaces) ? props.useWorkspaces : function () { return null; };
      const wsState = useWorkspaces(function (s) { return s; });
      const workspacePath = computeWorkspacePath(wsState);

      const [image, setImage] = React.useState(bg.image);
      const [blur, setBlur] = React.useState(bg.blur);
      const [alpha, setAlpha] = React.useState(bg.alpha);
      const [baseOpacity, setBaseOpacity] = React.useState(bg.baseOpacity);
      const [zoom, setZoom] = React.useState(bg.zoom);
      const [panX, setPanX] = React.useState(bg.panX);
      const [panY, setPanY] = React.useState(bg.panY);
      const [busy, setBusy] = React.useState(false);
      const [pathInput, setPathInput] = React.useState('bg1.jpg');
      const [error, setError] = React.useState(null);
      const [dirView, setDirView] = React.useState(null);
      const [browseError, setBrowseError] = React.useState(null);
      const [browsing, setBrowsing] = React.useState(false);

      React.useEffect(function () {
        if (workspacePath) {
          currentDir = workspacePath;
          browseDir(workspacePath);
          if (!bg.image) tryRestore(workspacePath);
        }
      }, [workspacePath]);

      const color = image ? image.color : { r: 120, g: 130, b: 150 };

      function browseDir(path) {
        setBrowsing(true);
        setBrowseError(null);
        host.call('listDir', { path: path })
          .then(function (res) {
            setDirView(res);
            setBrowsing(false);
          })
          .catch(function (err) {
            setBrowseError(err && err.message ? err.message : String(err));
            setBrowsing(false);
          });
      }

      function applyImage(dataUrl) {
        return dominantColor(dataUrl).then(function (c) {
          bg.image = { dataUrl: dataUrl, color: c };
          setImage(bg.image);
          setError(null);
          setBusy(false);
          applyCss();
          applyTheme();
          persistState(workspacePath);
        });
      }

      function loadImagePath(absPath) {
        setBusy(true);
        setError(null);
        host.call('readImage', { path: absPath })
          .then(function (res) {
            const dataUrl = res && res.dataUrl;
            if (!dataUrl) throw new Error('未返回图片数据');
            return applyImage(dataUrl);
          })
          .catch(function (err) {
            setError(err && err.message ? err.message : String(err));
            setBusy(false);
          });
      }

      function resolvePath(p) {
        const t = p.trim();
        if (t.charAt(0) === '/') return t;
        if (workspacePath) return workspacePath.replace(/\/+$/, '') + '/' + t;
        return '';
      }

      function onLoadFromWorkspace() {
        const abs = resolvePath(pathInput);
        if (!abs) { setError('无法确定工作区路径，请改用绝对路径'); return; }
        loadImagePath(abs);
      }

      function onFile(e) {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        setBusy(true);
        setError(null);
        readFileAsDataUrl(file)
          .then(applyImage)
          .catch(function (err) {
            setError(err && err.message ? err.message : String(err));
            setBusy(false);
          });
      }

      function setBlurVal(v) { bg.blur = v; setBlur(v); applyCss(); queueSave(); }
      function setAlphaVal(v) { bg.alpha = v; setAlpha(v); applyTheme(); queueSave(); }
      function setBaseOpacityVal(v) { bg.baseOpacity = v; setBaseOpacity(v); applyTheme(); queueSave(); }
      function setZoomVal(v) { bg.zoom = v; setZoom(v); applyCss(); queueSave(); }
      function setPanXVal(v) { bg.panX = v; setPanX(v); applyCss(); queueSave(); }
      function setPanYVal(v) { bg.panY = v; setPanY(v); applyCss(); queueSave(); }

      function removeBackground() {
        bg.image = null;
        setImage(null);
        applyCss();
        clearTheme();
        clearLegacyState();
        persistState(workspacePath);
      }

      const entries = dirView && dirView.entries ? dirView.entries : [];
      const dirs = [];
      const imgs = [];
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (e.type === 'directory') dirs.push(e);
        else if (e.type === 'file' && isImageName(e.name)) imgs.push(e);
      }

      return h('div', { style: { maxWidth: 600 } },
        h(Section, null,
          h(Label, null, '工作区图片浏览'),
          workspacePath ? h('div', null,
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 } },
              h('button', {
                onClick: function () { if (dirView && dirView.parent) browseDir(dirView.parent); },
                disabled: browsing || !dirView || !dirView.parent,
                style: buttonStyle
              }, '⬆ 上级'),
              h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, dirView ? dirView.path : (browsing ? '加载中…' : ''))
            ),
            browseError ? h(ErrorText, null, '浏览失败：' + browseError) : null,
            dirs.map(function (d) {
              return h('div', { key: 'd' + d.path, onClick: function () { browseDir(d.path); }, style: rowStyle }, '📁 ' + d.name);
            }),
            imgs.map(function (im) {
              return h('div', { key: 'f' + im.path, onClick: function () { loadImagePath(im.path); }, style: rowStyle }, '🖼 ' + im.name);
            }),
            (dirs.length === 0 && imgs.length === 0 && !browsing && !browseError) ? h(Hint, null, '该目录下没有图片或子目录') : null,
            (dirView && dirView.truncated) ? h(Hint, null, '条目过多，已截断显示前 2000 项') : null
          ) : h(Hint, null, '未获取到工作区路径，请手动输入或本机上传')
        ),
        h(Section, null,
          h(Label, null, '或手动输入路径'),
          h('div', { style: { display: 'flex', gap: 8 } },
            h('input', {
              type: 'text',
              value: pathInput,
              disabled: busy,
              onChange: function (e) { setPathInput(e.target.value); },
              placeholder: '例如 bg1.jpg 或绝对路径',
              style: inputStyle
            }),
            h('button', { onClick: onLoadFromWorkspace, disabled: busy, style: buttonStyle }, '加载')
          )
        ),
        h(Section, null,
          h(Label, null, '或从本机上传'),
          h('input', { type: 'file', accept: 'image/*', onChange: onFile, disabled: busy })
        ),
        busy ? h(Section, null, h(Hint, null, '正在解析图片…')) : null,
        error ? h(Section, null, h(ErrorText, null, '加载失败：' + error)) : null,
        h(Section, null,
          h(Label, null, '裁剪 · 缩放：' + zoom + '%'),
          h('input', {
            type: 'range', min: 100, max: 300, step: 5, value: zoom, disabled: !image,
            onChange: function (e) { setZoomVal(parseInt(e.target.value, 10)); },
            style: { width: '100%' }
          })
        ),
        h(Section, null,
          h(Label, null, '裁剪 · 水平位置：' + panX + '%'),
          h('input', {
            type: 'range', min: 0, max: 100, step: 1, value: panX, disabled: !image,
            onChange: function (e) { setPanXVal(parseInt(e.target.value, 10)); },
            style: { width: '100%' }
          })
        ),
        h(Section, null,
          h(Label, null, '裁剪 · 垂直位置：' + panY + '%'),
          h('input', {
            type: 'range', min: 0, max: 100, step: 1, value: panY, disabled: !image,
            onChange: function (e) { setPanYVal(parseInt(e.target.value, 10)); },
            style: { width: '100%' }
          })
        ),
        h(Section, null,
          h(Label, null, '虚化程度：' + blur + ' px'),
          h('input', {
            type: 'range', min: 0, max: 20, step: 0.5, value: blur, disabled: !image,
            onChange: function (e) { setBlurVal(parseFloat(e.target.value)); },
            style: { width: '100%' }
          })
        ),
        h(Section, null,
          h(Label, null, '主区蒙层透明度：' + Math.round(baseOpacity * 100) + '%'),
          h('input', {
            type: 'range', min: 20, max: 90, step: 1, value: Math.round(baseOpacity * 100), disabled: !image,
            onChange: function (e) { setBaseOpacityVal(parseInt(e.target.value, 10) / 100); },
            style: { width: '100%' }
          })
        ),
        h(Section, null,
          h(Label, null, '侧边栏透明度：' + Math.round(alpha * 100) + '%'),
          h('input', {
            type: 'range', min: 10, max: 90, step: 1, value: Math.round(alpha * 100), disabled: !image,
            onChange: function (e) { setAlphaVal(parseInt(e.target.value, 10) / 100); },
            style: { width: '100%' }
          })
        ),
        image ? h(Section, null,
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 10 } },
            h('span', { style: { width: 22, height: 22, borderRadius: 5, background: rgba(color, 1), border: '1px solid var(--dsw-alias-border-l2)', display: 'inline-block' } }),
            h('span', { style: { fontSize: 13, color: 'var(--dsw-alias-label-secondary)' } }, '侧边栏主色调 ' + hex(color))
          )
        ) : null,
        image ? h(Section, null,
          h('button', { onClick: removeBackground, disabled: busy, style: buttonStyle }, '移除背景')
        ) : null
      );
    }

    slots.inject('settings.section', function () {
      return slots.register(
        { name: 'settings.section', id: 'background-wallpaper', order: 50, label: '背景壁纸' },
        function (props) { return h(SettingsPanel, props); }
      );
    });
  }
};
