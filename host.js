const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes) {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    out += B64[b0 >> 2];
    out += B64[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < len ? B64[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += i + 2 < len ? B64[b2 & 63] : '=';
  }
  return out;
}

function mimeFromPath(path) {
  const lower = String(path).toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

function parentOf(path) {
  const p = path.replace(/\/+$/, '');
  if (p === '' || p === '/') return '/';
  const idx = p.lastIndexOf('/');
  if (idx <= 0) return '/';
  return p.slice(0, idx);
}

return {
  apply(ctx) {
    const fs = ctx.get('fs');
    if (fs === undefined) return;

    harness.handle('readImage', async function (args) {
      const path = (args && typeof args.path === 'string') ? args.path.trim() : '';
      if (!path) throw new Error('路径为空');
      const target = await fs.resolve(path);
      const bytes = await fs.readBytes(target, undefined, 20 * 1024 * 1024);
      return { dataUrl: 'data:' + mimeFromPath(path) + ';base64,' + bytesToBase64(bytes) };
    });

    harness.handle('listDir', async function (args) {
      const path = (args && typeof args.path === 'string') ? args.path.trim() : '';
      if (!path) throw new Error('路径为空');
      const target = await fs.resolve(path);
      const raw = await fs.listDir(target);
      const entries = raw.slice(0, 2000).map(function (e) {
        return { name: e.name, type: e.type, path: fs.processPath(e.target) };
      });
      return { path: path, parent: parentOf(path), entries: entries, truncated: raw.length > 2000 };
    });

    // Persist the background state to a file inside the workspace so it follows
    // the workspace (survives page reloads, platform restarts, and browser data clears).
    harness.handle('saveState', async function (args) {
      const dir = (args && typeof args.dir === 'string') ? args.dir : '';
      if (!dir) throw new Error('工作区路径为空');
      const state = (args && Object.prototype.hasOwnProperty.call(args, 'state')) ? args.state : null;
      const target = await fs.resolve('.dsh-bgwall-state.json', { cwd: dir });
      await fs.writeText(target, JSON.stringify(state));
      return { ok: true };
    });

    harness.handle('loadState', async function (args) {
      const dir = (args && typeof args.dir === 'string') ? args.dir : '';
      if (!dir) throw new Error('工作区路径为空');
      const target = await fs.resolve('.dsh-bgwall-state.json', { cwd: dir });
      const info = await fs.stat(target, undefined);
      if (info === undefined) return { state: null };
      const text = await fs.readText(target, undefined);
      try {
        return { state: JSON.parse(text) };
      } catch (e) {
        return { state: null };
      }
    });
  }
};
