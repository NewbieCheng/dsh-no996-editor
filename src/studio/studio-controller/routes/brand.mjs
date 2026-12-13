import { isBrowserPeer } from '../browser-admission.mjs';
import { readJsonBody } from '../http-body.mjs';
import {
  BRAND_OVERRIDE_PATH, brandOverridden, brandVersion, clearBrandOverride, getBrand, saveBrandOverride,
} from '../../../ui/brand.mjs';

/**
 * 「品牌与 Logo」页签的数据门。
 *
 * 三个动作，没有第四个：`snapshot` 读、`save` 写、`reset` 撤销覆盖。写的是用户目录下的
 * 覆盖文件，**包内的 brand/brand.json 永远不动**——否则一次改名就会跟着升级带到别人机器上。
 * 准入与其它面板路由一致：必须是本窗口浏览器发起的、已准入的 DSH 连接。
 */
const MAX_BODY = 4 * 1024;

function snapshot() {
  const brand = getBrand();
  return {
    version: brandVersion(),
    overridden: brandOverridden(),
    overriddenAt: BRAND_OVERRIDE_PATH,
    brand: {
      name: brand.name,
      nameEn: brand.nameEn,
      tagline: brand.tagline,
      vendor: brand.vendor,
      colors: brand.colors,
      upstream: brand.upstream,
    },
  };
}

export function createBrandRoutes({ ctx, register, track }) {
  return track(register({
    kind: 'exact',
    path: '/api/no996-openfilm/brand',
    async handler(req, res) {
      res.setHeader('cache-control', 'no-store');
      res.setHeader('content-type', 'application/json; charset=utf-8');
      const send = (status, payload) => res.writeHead(status).end(JSON.stringify(payload));
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      const admission = ctx.connection.admit({ headers: req.headers });
      if ('rejection' in admission) {
        send(admission.rejection, { code: admission.rejection === 403 ? 'DSH_ORIGIN_REJECTED' : 'DSH_SESSION_REQUIRED' });
        return;
      }
      if (!isBrowserPeer(ctx, req.headers, admission.peer)) { send(403, { code: 'DSH_BROWSER_REQUIRED' }); return; }

      let body;
      try {
        body = await readJsonBody(req, MAX_BODY);
      } catch {
        send(400, { code: 'BRAND_BODY' });
        return;
      }
      const action = typeof body?.action === 'string' ? body.action : 'snapshot';

      try {
        if (action === 'snapshot') { send(200, snapshot()); return; }
        if (action === 'save') {
          if (!body.edit || typeof body.edit !== 'object') { send(400, { code: 'BRAND_EDIT_REQUIRED' }); return; }
          saveBrandOverride(body.edit);
          send(200, snapshot());
          return;
        }
        if (action === 'reset') {
          clearBrandOverride();
          send(200, snapshot());
          return;
        }
        send(400, { code: 'BRAND_ACTION' });
      } catch (error) {
        const code = error?.code === 'BRAND_INVALID' ? 'BRAND_INVALID' : 'BRAND_UNAVAILABLE';
        send(code === 'BRAND_INVALID' ? 400 : 500, { code, message: String(error?.message ?? '') });
      }
    },
  }));
}
