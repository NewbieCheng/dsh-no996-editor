// DSH 0.3 binds browser logins to individual device peers. An API peer can
// also be an owner, so the principal alone is not proof of a browser login.
export function admitBrowser(ctx, req, peer) {
  const admission = peer ? { peer } : ctx.connection.admit({ headers: req.headers });
  if ('rejection' in admission) return admission;
  return isBrowserPeer(ctx, req.headers, admission.peer) ? admission : { rejection: 403, browserRequired: true };
}

export function isBrowserPeer(ctx, headers, current) {
  if (!current?.id || current.signal?.aborted) return false;
  if (current.id === ctx.connection.browserPeer?.id) return true;
  if (current.principal?.kind === 'owner' && current.interactions === 'answer') {
    // Desktop uses its own verifier, not DeviceHub. Re-admit ONLY its cookie
    // so an API credential plus a spoofed desktop cookie cannot qualify.
    const desktop = typeof headers?.cookie === 'string'
      ? headers.cookie.split(';').filter(part => /^\s*dsh-desktop-session\s*=/.test(part)) : [];
    if (desktop.length) {
      if (desktop.length !== 1) return false;
      const verified = ctx.connection.admit({ headers: { host: headers.host, origin: headers.origin, cookie: desktop[0].trim() } });
      return verified.peer?.id === current.id;
    }
    const device = ctx.get?.('deviceHub')?.lookup(current);
    return device?.kind === 'desktop' || device?.kind === 'browser';
  }
  return false;
}
