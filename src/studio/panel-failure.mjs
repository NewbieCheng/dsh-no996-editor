/** Desktop forwarding can return a bare 400 even when Studio is ready. */
export async function startDesktopStudio(bootstrap, consoleFallback, signal) {
  try { return await bootstrap(signal); }
  catch (error) {
    if (signal?.aborted || error?.code) throw error;
    if (error?.httpStatus === 400 && error.emptyResponse === true) {
      try { return await consoleFallback(signal); }
      catch (fallbackError) {
        if (signal?.aborted || /HTTP 503\b/.test(fallbackError?.message)) throw fallbackError;
        throw error;
      }
    }
    if (Number.isInteger(error?.httpStatus) && error.httpStatus !== 404) throw error;
    return consoleFallback(signal);
  }
}

const dependencies = new Map([
  ['STUDIO_KERNEL_MISSING', ['未找到 OpenFilm 内核。请在 DSH 插件管理中重新安装不加班剪辑。', 'OpenFilm is missing. Reinstall No996 Editor in DSH’s plugin manager.']],
  ['STUDIO_KERNEL_INVALID', ['无法读取 OpenFilm 内核版本。请重新安装完整的剪辑插件。', 'Cannot read the OpenFilm version. Reinstall the complete editor plugin.']],
  ['STUDIO_KERNEL_MISMATCH', ['剪辑插件与 OpenFilm 内核版本不匹配。请在 DSH 插件管理中重新安装同一版本的完整插件。', 'The editor and OpenFilm versions do not match. Reinstall the complete editor plugin in DSH.']],
  ['STUDIO_RENDERER_UNAVAILABLE', ['无法加载渲染组件 playwright-core。请检查安装是否完整，必要时重新安装剪辑插件。', 'Cannot load playwright-core. Check the installation and reinstall the editor if needed.']],
  ['STUDIO_ENTRY_UNAVAILABLE', ['无法加载 Studio 启动模块。请检查插件更新是否完整，重新安装后若仍失败，请复制诊断信息反馈。', 'Cannot load the Studio entry point. Check the update, reinstall the editor and share diagnostics if it persists.']],
  ['STUDIO_DEPENDENCY', ['无法加载剪辑依赖。请检查插件安装是否完整，若仍失败，请复制诊断信息反馈。', 'Cannot load an editor dependency. Check the installation and share diagnostics if it persists.']],
]);
export const isStudioDependencyFailure = code => dependencies.has(code);
export const studioDependencyMessages = locale => Object.fromEntries(Array.from(dependencies, ([code, hints]) => [code, hints[locale === 'zh' ? 0 : 1]]));
const hostCodes = new Set(['RESTART_REQUIRED', 'OFFICIAL_SHELL_UNAVAILABLE', 'STUDIO_START', 'STUDIO_CLOSE', 'STUDIO_PROXY_LISTEN_FAILED', ...dependencies.keys()]);
const directCodes = new Set(['STUDIO_DISPOSED', 'DSH_ORIGIN_REJECTED', 'DSH_SESSION_REQUIRED', 'DSH_BROWSER_REQUIRED']);
const CODES = new Set(['PANEL_BOOTSTRAP_FAILED', 'IFRAME_SILENT_TIMEOUT', 'VERSION_INCOMPATIBLE', ...hostCodes, ...directCodes]);
export const isStudioBootstrapFailure = code => hostCodes.has(code);

export function parseStudioBootstrapFailure(body) {
  if (directCodes.has(body)) return body;
  const code = /^Studio is unavailable \(([A-Z_]{1,64})\)$/.exec(body)?.[1];
  return hostCodes.has(code) ? code : undefined;
}

/** One allowlist for every surface that shows a failure code. */
export function safeStudioFailureCode(code) {
  return CODES.has(code) ? code : 'PANEL_BOOTSTRAP_FAILED';
}

/** The shareable report is assembled from an allowlist, never raw error text or iframe data. */
export function studioFailureSummary({ code, httpStatus, traceId, at = new Date(), attempt = 0 } = {}) {
  const safeCode = safeStudioFailureCode(code);
  const stage = safeCode === 'IFRAME_SILENT_TIMEOUT' ? 'shell-boot' : 'host-bootstrap';
  return ['No996 Studio · Startup diagnostic', `Time: ${at.toISOString()}`, `Stage: ${stage}`,
    `Code: ${safeCode}`, Number.isInteger(httpStatus) && httpStatus >= 400 && httpStatus <= 599 ? `HTTP: ${httpStatus}` : '',
    safeCode === 'STUDIO_PROXY_LISTEN_FAILED' && /^bind-[0-9a-f]{8}$/.test(traceId || '') ? `Trace: ${traceId}` : '',
    `Attempt: ${Number.isSafeInteger(attempt) && attempt >= 0 ? attempt + 1 : 1}`].filter(Boolean).join('\n');
}
